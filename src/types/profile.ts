export type Profile = {
  id: string;
  nombre: string;
  email: string;
  rol: "ADMIN" | "OPERADOR";
  activo: boolean;
  puede_revelar: boolean;
};
