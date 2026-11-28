"""
Test 13: Sionna RT channel adapter (Layer 2, optional dependency).

Skipped gracefully when sionna is not installed.  When present:

  - factory registration: ``create_channel("sionna_rt")`` resolves
  - FSPL control group: on flat ground the ray-traced path gain at 100 m
    / 3.5 GHz must sit near the analytic free-space value (the incoherent
    two-ray sum adds 0..+3 dB of ground-reflected power on top)
  - range scaling: doubling the distance costs ~6 dB
  - the adapter plugs into CommNetworkSimulator (multi-robot swarm sim)
  - batch solving: ``solve_network`` matches per-pair ``generate`` and is
    picked up by the network simulator's batch fast-path
  - differential update: quasi-static swarm steps skip ray tracing
"""

import sys
import os
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from comm.channel import SIONNA_AVAILABLE


def run():
    if not SIONNA_AVAILABLE:
        print("  [SKIP] sionna not installed — SionnaRT tests skipped")
        return

    from comm import Pose, RadioParameters, create_channel, CommNetworkSimulator
    from comm.channel.sionna_rt import SionnaRTChannel

    # ------------------------------------------------------------------
    print("  [1] Factory registration")
    assert "sionna_rt" in create_channel.__globals__["_CHANNEL_REGISTRY"]
    print("      OK — 'sionna_rt' in channel registry")

    # ------------------------------------------------------------------
    print("  [2] FSPL control group (100 m @ 3.5 GHz)")
    ch = SionnaRTChannel(carrier_hz=3.5e9)
    p0 = Pose(position=np.array([0.0, 0.0, 1.0]))
    p1 = Pose(position=np.array([100.0, 0.0, 1.0]))
    s = ch.generate(p0, p1, t=0.0)
    c = 2.99792458e8
    fspl_db = -20 * np.log10(4 * np.pi * 100.0 * 3.5e9 / c)  # path gain (negative)
    # The total power now aggregates |a|² over ALL paths (complex), so the
    # ground-reflected path adds up to ~+3 dB (grazing, |Γ|≈1) on top of
    # the direct-path FSPL.  Absolute-delay LOS judging needs no tolerance.
    assert fspl_db - 1.0 <= s.path_gain_db <= fspl_db + 4.0, \
        f"ray-traced {s.path_gain_db:.2f} dB vs FSPL {fspl_db:.2f} dB"
    assert s.los, "flat-ground direct path must be LOS"
    assert s.metadata["n_paths"] >= 2, \
        "two-ray geometry: direct + ground-reflected paths expected"
    print(f"      OK — ray-traced {s.path_gain_db:.2f} dB ≈ FSPL "
          f"{fspl_db:.2f} dB (+{s.path_gain_db - fspl_db:.2f} two-ray), "
          f"{s.metadata['n_paths']} paths")

    # ------------------------------------------------------------------
    print("  [3] Distance scaling (~6 dB per doubling, two-ray allowed)")
    s50 = ch.generate(p0, Pose(position=np.array([50.0, 0.0, 1.0])), t=0.0)
    delta = s50.path_gain_db - s.path_gain_db
    # Ray tracing includes the ground-reflected path; constructive
    # two-ray combining can push the delta beyond the pure-FSPL 6 dB.
    assert 4.0 < delta < 10.0, f"expected ~6 dB (two-ray), got {delta:.2f}"
    print(f"      OK — 50 m vs 100 m: {delta:.2f} dB (two-ray ground reflection)")

    # ------------------------------------------------------------------
    print("  [4] Plugs into CommNetworkSimulator (batch fast-path)")
    sim = CommNetworkSimulator(ch)
    for i, x in enumerate((0.0, 40.0, 80.0)):
        sim.add_node(f"r{i}", Pose(position=np.array([x, 0.0, 1.0])))
    snap = sim.step(t=0.0)
    up = sum(1 for l in snap.links if l.up)
    assert up >= 2, f"chain topology should have ≥2 live links, got {up}"
    # 3 nodes → 6 ordered pairs, all produced by ONE solver call.
    assert sim.n_channel_evals == 6, \
        f"batch fast-path must produce all 6 pairs, got {sim.n_channel_evals}"
    assert all(l.up for l in snap.links), "all chain links up on flat ground"
    result = sim.send("r0", "r2")
    assert result.delivered, "multi-hop delivery over ray-traced links"
    print(f"      OK — {up} links up (6 states, 1 solver call), "
          f"r0→r2 delivered via {result.path}")

    # ------------------------------------------------------------------
    print("  [5] ChannelState metrics populated")
    assert s.snr_db != 0.0 and s.capacity_bps > 0.0
    print(f"      OK — SNR {s.snr_db:.1f} dB, "
          f"capacity {s.capacity_bps / 1e6:.1f} Mbps")

    # ------------------------------------------------------------------
    print("  [6] Batch control group: solve_network == per-pair generate")
    nodes = {"a": Pose(position=np.array([0.0, 0.0, 1.0])),
             "b": Pose(position=np.array([40.0, 0.0, 1.0])),
             "c": Pose(position=np.array([80.0, 0.0, 1.0]))}
    batch = {(st.tx_id, st.rx_id): st
             for st in ch.solve_network(nodes, t=1.0)}
    assert len(batch) == 6, "3 nodes → 6 ordered pairs"
    for tx_id, tx_pose in nodes.items():
        for rx_id, rx_pose in nodes.items():
            if tx_id == rx_id:
                continue
            single = ch.generate(tx_pose, rx_pose, t=1.0,
                                 tx_id=tx_id, rx_id=rx_id)
            got = batch[(tx_id, rx_id)]
            # Batch is the fast approximate path: per-source ray streams
            # differ from single-source runs, so weak-path discovery can
            # deviate slightly (median 0, worst observed ~0.6 dB in
            # cluttered scenes; flat ground here matches exactly).
            assert abs(got.path_gain_db - single.path_gain_db) < 0.5, \
                (f"({tx_id}→{rx_id}) batch {got.path_gain_db:.3f} dB vs "
                 f"per-pair {single.path_gain_db:.3f} dB")
            assert got.los == single.los
            assert got.metadata["n_paths"] == single.metadata["n_paths"]
    max_dev = max(abs(st.path_gain_db
                      - ch.generate(nodes[st.tx_id], nodes[st.rx_id],
                                    t=1.0).path_gain_db)
                  for st in batch.values())
    print(f"      OK — 6 pairs match per-pair generate (max dev "
          f"{max_dev:.4f} dB)")

    # ------------------------------------------------------------------
    print("  [7] Differential update skips ray tracing for static swarms")
    diff_sim = CommNetworkSimulator(
        SionnaRTChannel(carrier_hz=3.5e9), dirty_threshold_m=0.05)
    for nid, pose in nodes.items():
        diff_sim.add_node(nid, pose)
    diff_sim.step(t=0.0)
    assert diff_sim.n_channel_evals == 6
    diff_sim.step(t=0.1)                     # nothing moved
    assert diff_sim.n_channel_evals == 6, \
        "static swarm step must skip the solver entirely"
    diff_sim.step(poses={"b": Pose(position=np.array([40.02, 0.0, 1.0]))},
                  t=0.2)                     # 2 cm < 5 cm threshold
    assert diff_sim.n_channel_evals == 6, \
        "sub-threshold jitter must not re-ray-trace"
    snap3 = diff_sim.step(
        poses={"b": Pose(position=np.array([45.0, 0.0, 1.0]))}, t=0.3)
    assert diff_sim.n_channel_evals == 10, \
        "5 m move must re-ray-trace the 4 pairs touching 'b' (1 call)"
    assert all(l.up for l in snap3.links), "links stay up after the move"
    print("      OK — static/jitter steps: 0 solver calls; 5 m move: "
          "1 batched call for 4 pairs")

    print("\n  All Sionna RT tests passed.")


if __name__ == "__main__":
    run()
