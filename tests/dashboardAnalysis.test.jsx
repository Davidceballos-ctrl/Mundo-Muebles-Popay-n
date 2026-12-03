import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppContext } from "../src/context/AppContext.jsx";
import PQRSFPage from "../src/pages/PQRSFPage.jsx";
import ReorderPointCard from "../src/components/ReorderPointCard.jsx";
import PurchasesPage from "../src/pages/PurchasesPage.jsx";
import { calculateReorderPoints } from "../src/utils/reorderPoint.js";
import { today } from "../src/utils/format.js";

describe("Análisis ejecutivo del chatbot", () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      disconnect() {}
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem("mm_pqrsfAgentAnalysis");
  });

  const cases = [
    { id: "active", estado: "Pendiente", tipo: "Petición", descripcion: "Mi pedido lleva cinco días de retraso.", fecha: today() },
    { id: "closed", estado: "Solucionada", tipo: "Queja", descripcion: "La factura tiene un error.", fecha: today() },
  ];

  function TestPqrsf() {
    const [pqrsf, setPqrsf] = useState(cases);
    return <AppContext.Provider value={{ pqrsf, setPqrsf, currentUser: { nombre: "Gerencia" }, toast: () => {} }}>
      <PQRSFPage />
    </AppContext.Provider>;
  }

  it("envía solo pendientes a n8n, valida la evidencia y actualiza el Pareto al cerrar", async () => {
    const result = {
      classifications: [{ id: "active", type: "Q", category: "Logística y Entregas", urgency: "Alta" }],
      pareto: "formato cuantitativo antiguo",
      qualitative: [
        { title: "Demora de entrega", diagnosis: "El pedido superó el plazo reportado.", action: "Logística debe revisar la guía hoy.", case_ids: ["active"] },
        { title: "Cobro descartado", diagnosis: "Error de facturación", action: "Auditar la compra", case_ids: ["active", "closed"] },
      ],
    };
    const call = vi.fn(async () => ({
      ok: true,
      text: async () => JSON.stringify([{ output: `Resultado del agente\n\`\`\`json\n${JSON.stringify(result)}\n\`\`\`` }]),
    }));
    vi.stubGlobal("fetch", call);
    render(<TestPqrsf />);
    expect(await screen.findByText("Logística debe revisar la guía hoy.")).toBeInTheDocument();
    const sent = JSON.parse(call.mock.calls[0][1].body).chatInput;
    expect(sent).toContain(cases[0].descripcion);
    expect(sent).not.toContain(cases[1].descripcion);
    expect(screen.queryByText("Cobro descartado")).not.toBeInTheDocument();
    expect(screen.getByText("Urgencia: Alta")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /sin resolver/i }));
    fireEvent.click(screen.getByRole("button", { name: "Marcar solucionada" }));
    expect(screen.getByText("No hay solicitudes abiertas o pendientes.")).toBeInTheDocument();
    expect(screen.getByText("No hay solicitudes en este alcance")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Actualizar análisis" })).toBeDisabled();
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("conserva el análisis local cuando el webhook no está configurado", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: false, status: 503, text: async () => JSON.stringify({ error: "Webhook sin configurar" }),
    }));
    render(<TestPqrsf />);
    expect(await screen.findByText(/enviar seguimiento automático/i)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Webhook sin configurar");
    await waitFor(() => {
      expect(screen.getByText(/último análisis/i)).toHaveTextContent("Análisis local de respaldo");
    });
  });

  it("respeta una respuesta explícita sin hallazgos y conserva el caso para revisión", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      text: async () => JSON.stringify({ output: {
        classifications: [{ id: "active", type: "Q", category: "Logística y Entregas", urgency: "Alta" }],
        qualitative: [],
      } }),
    }));
    render(<TestPqrsf />);
    expect(await screen.findByText("No se identificaron hallazgos respaldados por los mensajes.")).toBeInTheDocument();
    expect(screen.getByText("Revisar casos sin diagnóstico")).toBeInTheDocument();
    expect(screen.queryByText(/análisis local de respaldo/i)).not.toBeInTheDocument();
  });
});

const product = { id: "p1", nombre: "Mesa", proveedorId: "pr1", variantes: [
  { id: "v1", medida: "Grande", stock: 5, stockSeguridad: 2, kardex: [] },
] };
const providers = [{ id: "pr1", nombre: "Proveedor", plazoEntregaDias: 3 }];

describe("Punto de reorden", () => {
  it("combina salidas y ventas sin duplicarlas y usa plazos medidos de recepciones", () => {
    const date = "2026-12-03";
    const movements = [
      { tipo: "Salida", fecha: date, cantidad: 10, obs: "Venta #abc12345" },
      { tipo: "Salida", fecha: date, cantidad: 12, obs: "Despacho mayorista" },
      { tipo: "Salida", fecha: date, cantidad: 100, obs: "Anulación compra — Proveedor" },
    ];
    const products = [{ ...product, variantes: [{ ...product.variantes[0], kardex: movements }] }];
    const sales = [
      { id: "abc12345full", fecha: date, items: [{ nombre: "Mesa", medida: "Grande", cant: 10 }] },
      { id: "new-sale", fecha: date, items: [{ pid: "p1", vid: "v1", cant: 8 }] },
      { id: "outside", fecha: "2026-11-03", items: [{ pid: "p1", vid: "v1", cant: 100 }] },
    ];
    const purchases = [
      { proveedor: "Proveedor", fechaPedido: "2026-11-28", fecha: "2026-12-01" },
      { proveedor: "Proveedor", fechaPedido: "2026-11-28", fecha: "2026-12-03" },
      { proveedor: "Proveedor", fechaPedido: "2026-11-10", fecha: date, estado: "Pendiente" },
    ];
    const [row] = calculateReorderPoints({ products, sales, purchases, providers, date });
    expect(row).toMatchObject({ dailyDemand: 1, leadDays: 4, reorderPoint: 6, suggested: 5, status: "reorder" });
    const [ordered] = calculateReorderPoints({
      products, sales, providers, date,
      purchases: [...purchases, { productoId: "p1", varianteId: "v1", estado: "Pendiente", cantidad: 5 }],
    });
    expect(ordered).toMatchObject({ stock: 5, reorderPoint: 6, suggested: 0, pending: 5 });
    const [missing] = calculateReorderPoints({ products, sales, purchases: [], providers: [], date });
    expect(missing).toMatchObject({ leadDays: null, reorderPoint: null, status: "missing" });
  });

  it("abre una orden con los datos de la alerta y suma stock solo al recibirla", () => {
    function TestERP() {
      const [products, setProducts] = useState([{ ...product, variantes: [{ ...product.variantes[0], stock: 2 }] }]);
      const [purchases, setPurchases] = useState([]);
      const reorderPoints = calculateReorderPoints({ products, sales: [], purchases, providers, date: today() });
      return (
        <AppContext.Provider value={{ products, setProducts, purchases, setPurchases, providers,
          reorderPoints, currentUser: { rol: "Bodeguero" }, toast: () => {} }}>
          <output aria-label="Stock de la prueba">{products[0].variantes[0].stock}</output>
          <Routes>
            <Route path="/" element={<ReorderPointCard />} />
            <Route path="/compras" element={<PurchasesPage />} />
          </Routes>
        </AppContext.Provider>
      );
    }
    render(<MemoryRouter><TestERP /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Generar orden de compra" }));
    expect(screen.getByDisplayValue("Proveedor")).toBeInTheDocument();
    expect(screen.getByDisplayValue("1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(screen.getByText("Pendiente")).toBeInTheDocument();
    expect(screen.getByLabelText("Stock de la prueba")).toHaveTextContent("2");
    fireEvent.click(screen.getByRole("button", { name: "Editar compra" }));
    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "Recibida" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(screen.getByLabelText("Stock de la prueba")).toHaveTextContent("3");
  });
});
