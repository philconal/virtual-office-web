import { Mesh, MeshStandardMaterial, Object3D } from "three";
import { describe, expect, it } from "vitest";
import { avatarId, fadeAvatar, tintShirt } from "./avatar";

const mesh = (name: string, color: string) => {
  const m = new Mesh();
  m.material = new MeshStandardMaterial({ name, color });
  return m;
};
const hex = (m: Mesh) => (m.material as MeshStandardMaterial).color.getHexString();

describe("avatar", () => {
  it("picks the GLB by avatar kind", () => {
    expect(avatarId({ avatar: "robot" })).toBe("CH_Robot");
    expect(avatarId({ avatar: "human" })).toBe("CH_Agent");
  });

  it("tints only the shirt material and leaves the shared original alone", () => {
    const root = new Object3D();
    const shirt = mesh("MI_ShirtOxford", "#808080"), skin = mesh("MI_Skin", "#808080");
    const original = shirt.material;
    root.add(shirt, skin);
    tintShirt(root, "#ff0000");
    expect(hex(shirt)).toBe("ff0000");
    expect(hex(skin)).toBe("808080");
    expect(shirt.material).not.toBe(original);
    expect((original as MeshStandardMaterial).color.getHexString()).toBe("808080");
  });

  it("fades a copy of the materials and restores the original", () => {
    const root = new Object3D(), body = mesh("MI_Skin", "#808080");
    const original = body.material as MeshStandardMaterial;
    root.add(body);
    fadeAvatar(root, true);
    const faded = body.material as MeshStandardMaterial;
    expect(faded).not.toBe(original);
    expect([faded.transparent, faded.opacity]).toEqual([true, 0.35]);
    expect([original.transparent, original.opacity]).toEqual([false, 1]);
    fadeAvatar(root, false);
    expect(body.material).toBe(original);
    fadeAvatar(root, true);
    expect(body.material).toBe(faded);
  });
});
