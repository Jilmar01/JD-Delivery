// Catálogo inicial de productos. Al arrancar, el order-service crea los que falten en la
// tabla "products" (no cambia los que ya existen, por si el admin editó su precio o stock).
// Los nombres deben coincidir con el catálogo del frontend (ahí están las fotos).
export const CATALOGO_INICIAL = [
  { name: "Combo Burger y Cola", category: "combos", price: 11.9 },
  { name: "Combo Burger y Papas", category: "combos", price: 10.5 },
  { name: "Combo Pizza Pepperoni", category: "combos", price: 13.9 },
  { name: "Pizza", category: "pizzas", price: 12.5 },
  { name: "Pizza BBQ", category: "pizzas", price: 13.5 },
  { name: "Hamburguesa", category: "hamburguesas", price: 8.75 },
  { name: "Papas Parmesano", category: "hamburguesas", price: 4.5 },
  { name: "Costillas BBQ", category: "hamburguesas", price: 16.9 },
  { name: "Pollo", category: "pollo", price: 10.25 },
  { name: "Alitas BBQ", category: "pollo", price: 9.5 },
  { name: "Nuggets crujientes", category: "pollo", price: 6.5 },
  { name: "Sushi", category: "sushi", price: 15 },
  { name: "Bandeja de Sushi", category: "sushi", price: 24 },
  { name: "Pasta Penne", category: "fuertes", price: 9.9 },
  { name: "Tacos al pastor", category: "fuertes", price: 8.5 },
  { name: "Ensalada", category: "ensaladas", price: 6.5 },
  { name: "Donas glaseadas", category: "postres", price: 5.5 },
  { name: "Brownie de chocolate", category: "postres", price: 4.75 },
  { name: "Cheesecake de frambuesa", category: "postres", price: 5.9 },
  { name: "Parfait de chocolate", category: "postres", price: 5.25 },
  { name: "Limonada", category: "bebidas", price: 3.25 },
  { name: "Jugo de naranja", category: "bebidas", price: 3.5 },
  { name: "Batido de frutos rojos", category: "bebidas", price: 4.5 },
  { name: "Café latte", category: "bebidas", price: 2.9 },
  { name: "Gaseosa", category: "bebidas", price: 1.75 },
];

// Stock inicial generoso: es una demo y no queremos que se agote en las pruebas.
export const STOCK_INICIAL = 1000;
