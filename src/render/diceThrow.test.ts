import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  FACE_VALUES,
  faceUp,
  planThrow,
  poseAt,
  throwLength,
} from "./diceThrow.ts";

// Outward normal of each BoxGeometry face, in material order.
const NORMALS = [
  new Vector3(1, 0, 0),
  new Vector3(-1, 0, 0),
  new Vector3(0, 1, 0),
  new Vector3(0, -1, 0),
  new Vector3(0, 0, 1),
  new Vector3(0, 0, -1),
];

function upFace(q: ReturnType<typeof faceUp>): number | undefined {
  const i = NORMALS.findIndex((n) => n.clone().applyQuaternion(q).z > 0.999);
  return FACE_VALUES[i];
}

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

describe("faceUp", () => {
  it("turns every value toward the camera, whatever the yaw", () => {
    for (let v = 1; v <= 6; v++) {
      expect(upFace(faceUp(v))).toBe(v);
      expect(upFace(faceUp(v, 0.4))).toBe(v);
    }
  });

  it("puts opposite faces on 7", () => {
    for (let i = 0; i < 6; i += 2)
      expect((FACE_VALUES[i] ?? 0) + (FACE_VALUES[i + 1] ?? 0)).toBe(7);
  });
});

describe("throws", () => {
  const plans = planThrow({
    values: [6, 2, 5],
    center: new Vector3(1, 2, 0),
    from: new Vector3(1, -1, 0),
    reach: 12,
    rand: seeded(7),
  });

  it("start off to the side they're thrown from", () => {
    for (const plan of plans) {
      const start = poseAt(plan, 0).position;
      expect(start.distanceTo(plan.to)).toBeGreaterThan(9);
      expect(start.x).toBeGreaterThan(plan.to.x);
    }
  });

  it("land flat in a row showing the rolled values", () => {
    const end = throwLength(plans);
    const poses = plans.map((p) => poseAt(p, end));
    expect(poses.map((p) => upFace(p.quaternion))).toEqual([6, 2, 5]);
    for (const [i, pose] of poses.entries()) {
      expect(pose.lift).toBeCloseTo(0);
      expect(pose.position.z).toBeCloseTo(0.5);
      expect(pose.position.y).toBeCloseTo(2);
      expect(pose.position.x).toBeCloseTo(1 + (i - 1) * 1.25);
    }
  });

  it("tumble on the way", () => {
    const mid = poseAt(plans[0]!, throwLength(plans) / 3);
    expect(mid.quaternion.angleTo(plans[0]!.end)).toBeGreaterThan(0.3);
  });
});
