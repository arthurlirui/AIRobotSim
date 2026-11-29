"""
City-level RL: multi-intersection traffic-signal control (Phase 4).

* :class:`CitySignalEnv` — N signalised junctions sharing the toy
  queue model of ``algorithms.traffic``: Poisson arrivals, one vehicle
  discharged per second of green (green phase + opposing arm).  The
  observation per junction is the 4 queues plus the current phase
  (one-hot); the action is the next green phase (discrete 0–3).
  Reward = −(total queue + switch penalty), so a policy that both
  serves demand and avoids flip-flopping scores highest.
* :class:`SignalPolicy` — linear softmax policy (numpy-only, matching
  the zero-dependency contract of :mod:`rl.policy`).
* :func:`train_signal_policy` — REINFORCE with a moving-average
  baseline, the discrete sibling of :class:`rl.algo.ReinforceTrainer`.

Run the demo:  ``python -m rl.city_envs``
"""

from __future__ import annotations

import numpy as np


class CitySignalEnv:
    """N-junction signal control with per-step queue dynamics."""

    def __init__(self, n_intersections: int = 3, demand: tuple = (0.3, 0.06),
                 demand_schedule: bool = True,
                 horizon: int = 120, green_time: float = 8.0,
                 min_green: float = 4.0, switch_penalty: float = 0.3,
                 serve_reward: float = 0.8,
                 seed: int = 0):
        """
        ``demand``: (NS, EW) per-arm arrival rates [veh/s].  With
        ``demand_schedule`` the peak flips from NS to EW at mid-episode —
        the time-varying regime where adaptive control genuinely beats
        any fixed cycle (static demand makes fixed cycles near-optimal,
        which is exactly why the schedule is on by default).
        """
        self.n = int(n_intersections)
        self.demand_ns, self.demand_ew = float(demand[0]), float(demand[1])
        self.demand_schedule = demand_schedule
        self.horizon = int(horizon)
        self.green_time = green_time
        self.min_green = min_green
        self.switch_penalty = switch_penalty
        self.serve_reward = serve_reward
        self.rng = np.random.default_rng(seed)
        self._seed = seed
        self._t = 0
        self.arm_demand = self._current_demand()
        self.reset()

    def _current_demand(self) -> list[float]:
        if self.demand_schedule and self._t >= self.horizon // 2:
            return [self.demand_ew, self.demand_ns,
                    self.demand_ew, self.demand_ns]
        return [self.demand_ns, self.demand_ew,
                self.demand_ns, self.demand_ew]

    # -- spaces ---------------------------------------------------------

    @property
    def observation_dim(self) -> int:
        return 8                      # 4 queues + 4-dim phase one-hot

    @property
    def action_dim(self) -> int:
        return 4                      # green approach index

    # -- gym-style API ----------------------------------------------------

    def set_episode_counter(self, count: int) -> None:
        """Force the episode counter used for per-episode seed derivation.

        用于共同随机数（CRN）配对比较：把计数器回拨后，两条策略会在
        **完全相同的噪声实现序列**上评估（``fixed_cycle_reward`` 的
        "same demand" 语义），消除跨实现的方差对对照结论的污染。
        """
        self._episode_count = int(count)

    def reset(self) -> np.ndarray:
        # 每次 reset 派生新种子（episode 计数混入），否则所有 episode 的
        # 泊松到达噪声逐位相同——RL 会过拟合单一噪声实现，"平均"对照
        # 也是假方差缩减（审查 M4）。
        self._episode_count = getattr(self, "_episode_count", 0) + 1
        self.rng = np.random.default_rng(self._seed + self._episode_count)
        self.queues = np.zeros((self.n, 4))
        self.phase = np.zeros(self.n, dtype=int)
        self.elapsed = np.zeros(self.n)
        self._t = 0
        self._last_reward = 0.0
        self.arm_demand = self._current_demand()
        return self._observation()

    def _observation(self) -> np.ndarray:
        """Flattened per-junction observations: (n × 8,)."""
        obs = []
        for i in range(self.n):
            onehot = np.zeros(4)
            onehot[self.phase[i]] = 1.0
            obs.append(np.concatenate([self.queues[i] / 10.0, onehot]))
        return np.concatenate(obs)

    def step(self, actions) -> tuple:
        """
        ``actions``: array of n ints (next desired green phase per
        junction).  The min-green constraint overrides premature
        switching, exactly like the AdaptiveSignal algorithm.
        """
        actions = np.atleast_1d(np.asarray(actions, dtype=int))
        if actions.shape[0] == 1 and self.n > 1:
            actions = np.tile(actions, self.n)

        # (possibly scheduled) arrivals
        self.arm_demand = self._current_demand()
        for i in range(self.n):
            for a in range(4):
                self.queues[i, a] += self.rng.poisson(
                    self.arm_demand[a])

        # phase transitions with min-green guard
        switched = 0
        for i in range(self.n):
            want = int(np.clip(actions[i], 0, 3))
            if want != self.phase[i] and self.elapsed[i] >= self.min_green:
                self.phase[i] = want
                self.elapsed[i] = 0.0
                switched += 1
            else:
                self.elapsed[i] += 1.0

        # discharge (green arm + opposing arm)
        served = 0
        for i in range(self.n):
            for p in (self.phase[i], (self.phase[i] + 2) % 4):
                if self.queues[i, p] > 0:
                    self.queues[i, p] -= 1
                    served += 1

        total_queue = float(self.queues.sum())
        # shaped reward: immediate credit for vehicles served (the green
        # choice pays off the same tick — without it REINFORCE collapses
        # into the "never switch" local optimum), minus queue pressure
        # and the switch penalty
        reward = (self.serve_reward * served / self.n
                  - total_queue / self.n / 10.0
                  - self.switch_penalty * switched / self.n)
        self._t += 1
        self._last_reward = reward
        terminated = False
        truncated = self._t >= self.horizon
        info = {"total_queue": total_queue, "served": served,
                "switched": switched}
        return self._observation(), reward, terminated, truncated, info


class SignalPolicy:
    """Linear softmax policy: logits = W @ obs + b per junction."""

    def __init__(self, obs_dim: int = 8, n_actions: int = 4,
                 lr: float = 0.05, seed: int = 0):
        self.obs_dim, self.n_actions = obs_dim, n_actions
        self.lr = lr
        self.rng = np.random.default_rng(seed)
        self.W = self.rng.normal(0, 0.01, (obs_dim, n_actions))
        self.b = np.zeros(n_actions)

    def logits(self, obs8: np.ndarray) -> np.ndarray:
        return obs8 @ self.W + self.b

    def act(self, obs8: np.ndarray, greedy: bool = False) -> int:
        z = self.logits(obs8)
        z -= z.max()
        p = np.exp(z)
        p /= p.sum()
        if greedy:
            return int(np.argmax(p))
        return int(self.rng.choice(self.n_actions, p=p))

    def grad_log_prob(self, obs8: np.ndarray, action: int) -> dict:
        """∇ log π(a|s) for the softmax policy (used by REINFORCE)."""
        z = self.logits(obs8)
        z -= z.max()
        p = np.exp(z)
        p /= p.sum()
        onehot = np.zeros(self.n_actions)
        onehot[action] = 1.0
        return {"W": np.outer(obs8, onehot - p),
                "b": onehot - p}

    def apply_grad(self, grad: dict, weight: float) -> None:
        self.W += self.lr * weight * grad["W"]
        self.b += self.lr * weight * grad["b"]


def train_signal_policy(env: CitySignalEnv, iterations: int = 250,
                        lr: float = 0.03,
                        seed: int = 0) -> tuple[SignalPolicy, list[float]]:
    """
    REINFORCE with a moving-average baseline and return-std advantage
    normalisation over whole episodes.

    Returns (policy, per-iteration mean episode reward).
    """
    policy = SignalPolicy(lr=lr, seed=seed)
    baseline = 0.0
    history = []
    for it in range(iterations):
        obs = env.reset()
        transitions = []
        total = 0.0
        done = False
        while not done:
            # every junction shares the policy; obs is flattened n×8
            actions = [policy.act(obs[i * 8:(i + 1) * 8])
                       for i in range(env.n)]
            next_obs, r, term, trunc, _ = env.step(actions)
            for i in range(env.n):
                transitions.append((obs[i * 8:(i + 1) * 8], actions[i], r))
            total += r
            obs = next_obs
            done = term or trunc
        # discounted returns and the normalised advantage
        G = 0.0
        returns = []
        for (_, _, r) in reversed(transitions):
            G = r + 0.99 * G
            returns.append(G)
        returns.reverse()
        baseline = 0.9 * baseline + 0.1 * float(np.mean(returns))
        std = float(np.std(returns)) + 1e-6
        for (o, a, _), g in zip(transitions, returns):
            policy.apply_grad(policy.grad_log_prob(o, a),
                              weight=(g - baseline) / std)
        history.append(total / env.horizon)
    return policy, history


def fixed_cycle_reward(env: CitySignalEnv, iterations: int = 20) -> float:
    """Baseline: round-robin fixed cycle on the same demand."""
    rewards = []
    for _ in range(iterations):
        env.reset()
        total = 0.0
        for t in range(env.horizon):
            # fixed 8 s cycle: phase = (t // 8) % 4
            phase = (t // 8) % 4
            _, r, term, trunc, _ = env.step([phase] * env.n)
            total += r
            if term or trunc:
                break
        rewards.append(total / env.horizon)
    return float(np.mean(rewards))


if __name__ == "__main__":
    env = CitySignalEnv(n_intersections=3, seed=0)
    policy, history = train_signal_policy(env)
    baseline = fixed_cycle_reward(env)
    print(f"RL mean reward (late): {np.mean(history[-10:]):.2f}")
    print(f"Fixed-cycle baseline:  {baseline:.2f}")
