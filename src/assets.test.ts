import { expect, it } from "vitest";
import { assetUrl } from "./assets";

it("loads the plain glb, never the ktx2 variant", () =>
  expect(assetUrl({ glb: "items/SM_Bench/SM_Bench.glb", glb_ktx2: "items/SM_Bench/SM_Bench.ktx2.glb" } as never))
    .toBe("/kit/items/SM_Bench/SM_Bench.glb"));
