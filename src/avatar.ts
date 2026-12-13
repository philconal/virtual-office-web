import { Color, Mesh, MeshStandardMaterial, type Material, type Object3D } from "three";

export const SHIRT = "MI_ShirtOxford";

export const avatarId = ({ avatar }: { avatar: "human" | "robot" }) => (avatar === "robot" ? "CH_Robot" : "CH_Agent");

export function tintShirt(scene: Object3D, color: string) {
  scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const swap = (mat: Material) => {
      if (mat.name !== SHIRT) return mat;
      const c = mat.clone() as MeshStandardMaterial;
      c.color = new Color(color);
      return c;
    };
    m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material);
  });
}

const FADED = 0.35;

// vật liệu dùng chung giữa các bản clone: chỉ làm mờ bản sao riêng, giữ bản gốc để bật lại
export function fadeAvatar(scene: Object3D, dim: boolean) {
  const fade = (mat: Material) => Object.assign(mat.clone(), { transparent: true, opacity: FADED, depthWrite: false });
  scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const solid = (m.userData.solid ??= m.material);
    if (dim) m.userData.faded ??= Array.isArray(solid) ? solid.map(fade) : fade(solid);
    m.material = dim ? m.userData.faded : solid;
  });
}
