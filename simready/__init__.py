"""
SimReady integration: NVIDIA SimReady OpenUSD assets on the AIRobotSim
simulation stack.

NVIDIA's SimReady standard (https://github.com/NVIDIA/simready-foundation)
makes 3D assets carry their simulation properties — mass, inertia,
collision, friction, semantic labels — as OpenUSD metadata, validated
against per-runtime *profiles* (PhysX / Isaac, MuJoCo, Newton).

This package connects that ecosystem to AIRobotSim:

- ``adapter``      parses a SimReady prop's USD interface file into a
                    structured :class:`~simready.adapter.SimReadyProp`
                    (needs only ``usd-core``, no Isaac Sim);
- ``mujoco_bridge`` compiles the prop into an MJCF scene with the
                    authored physics preserved verbatim and runs a
                    drop-test fidelity check on the MuJoCo backend;
- ``demo_drop_test`` is the runnable end-to-end demo.

See ``docs/simready-module-design.md`` for the full research notes,
the submodule feasibility verdict, and the roadmap (validation CLI,
HF asset store sync, robot profiles).
"""
