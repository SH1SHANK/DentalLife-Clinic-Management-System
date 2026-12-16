export const duration = { hero: 3500, startup: 700, reduced: 150 }
export type Variant = keyof typeof duration
export type Theme = "light" | "dark"
export type Overshoot = 12 | 6
const common = {
  life: "#e6016d",
  pink: ["#f00274", "#ef0273", "#e9016f"],
  blue: ["#00a9e9", "#018bce", "#0192d4"],
}
export const palette = {
  light: { ...common, paper: "#fcfbfc", dental: "#3e084f", tooth: "#490e59", subtitle: "#48454a" },
  dark: { ...common, paper: "none", dental: "#fcfaff", tooth: "#fcfaff", subtitle: "#fcfaff" },
}
