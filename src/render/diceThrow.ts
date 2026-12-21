import { Quaternion, Vector3 } from "three";

// Dice live on a table at z = 0, seen from straight above (+z). A die is 1 unit across.

// Pip centers for each value, on a 100 × 100 face.
export const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 26],
    [72, 26],
    [28, 50],
    [72, 50],
    [28, 74],
    [72, 74],
  ],
};

// Value on each BoxGeometry face, in its material order: +x, -x, +y, -y, +z, -z.
export const FACE_VALUES = [2, 5, 3, 4, 1, 6] as const;

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

// Turns the die so `value` faces the camera, then spins it `yaw` radians about the vertical.
export function faceUp(value: number, yaw = 0): Quaternion {
  const face = new Quaternion();
  if (value === 6) face.setFromAxisAngle(X, Math.PI);
  else if (value === 2) face.setFromAxisAngle(Y, -Math.PI / 2);
  else if (value === 5) face.setFromAxisAngle(Y, Math.PI / 2);
  else if (value === 3) face.setFromAxisAngle(X, Math.PI / 2);
  else if (value === 4) face.setFromAxisAngle(X, -Math.PI / 2);
  return new Quaternion().setFromAxisAngle(Z, yaw).multiply(face);
}

export interface ThrowPlan {
  from: Vector3;
  to: Vector3;
  end: Quaternion;
  delay: number;
  duration: number;
  hop: number;
  wobble: number;
}

export interface Pose {
  position: Vector3;
  quaternion: Quaternion;
  // Height of the die's bottom above the table, for its shadow.
  lift: number;
}

const HALF = 0.5;
const BOUNCES = 3;

// Seconds until every die in the throw has come to rest.
export function throwLength(plans: ThrowPlan[]): number {
  return Math.max(0, ...plans.map((p) => p.delay + p.duration));
}

// Where a die is `t` seconds into its throw. It rolls along the table without slipping, so the
// spin left over always unwinds to exactly `end` as it lands.
export function poseAt(plan: ThrowPlan, t: number): Pose {
  const u = Math.min(1, Math.max(0, (t - plan.delay) / plan.duration));
  const p = 1 - (1 - u) ** 3;
  const travel = plan.to.clone().sub(plan.from);
  const dist = travel.length();
  const dir = dist > 0 ? travel.clone().divideScalar(dist) : X.clone();
  const lift =
    plan.hop * Math.abs(Math.sin(Math.PI * BOUNCES * u)) * (1 - u) ** 2;
  const position = plan.from
    .clone()
    .lerp(plan.to, p)
    .setZ(HALF + lift);
  const remaining = (dist * (1 - p)) / HALF;
  const roll = new Quaternion().setFromAxisAngle(
    Z.clone().cross(dir).normalize(),
    -remaining,
  );
  const wobble = new Quaternion().setFromAxisAngle(
    dir,
    plan.wobble * (1 - u) ** 2 * Math.sin(9 * u),
  );
  const quaternion = wobble.multiply(roll).multiply(plan.end);
  return { position, quaternion, lift };
}

export interface ThrowSpec {
  values: number[];
  // Table position of the middle of the row the dice settle in.
  center: Vector3;
  // Direction the dice come in from (they start off screen that way).
  from: Vector3;
  // How far off the landing spot they start.
  reach: number;
  rand?: () => number;
}

const SPACING = 1.25;

export function planThrow(spec: ThrowSpec): ThrowPlan[] {
  const rand = spec.rand ?? Math.random;
  const dir = spec.from.clone().setZ(0).normalize();
  const side = new Vector3(-dir.y, dir.x, 0);
  const n = spec.values.length;
  return spec.values.map((value, i) => {
    const to = spec.center
      .clone()
      .add(new Vector3((i - (n - 1) / 2) * SPACING, 0, 0))
      .setZ(0);
    const from = to
      .clone()
      .addScaledVector(dir, spec.reach * (0.9 + 0.2 * rand()))
      .addScaledVector(side, (rand() - 0.5) * 2);
    return {
      from,
      to,
      end: faceUp(value, (rand() - 0.5) * 0.6),
      delay: i * 0.07 + rand() * 0.05,
      duration: 0.95 + rand() * 0.15,
      hop: 1.6 + rand() * 0.8,
      wobble: (rand() - 0.5) * 1.4,
    };
  });
}
