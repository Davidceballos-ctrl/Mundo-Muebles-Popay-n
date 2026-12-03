const CATEGORY_RULES = [
  {
    category: "Calidad y Materiales",
    words: ["calidad", "material", "tela", "madera", "costura", "espuma", "durabilidad", "estructura", "defecto", "danado", "roto", "acabado", "limpieza", "limpiar", "limpie", "limpio", "limpia", "aseo", "mancha", "manchado", "suciedad", "polvo", "aspirar", "lavar", "lavado", "desinfectar", "desmanchar"],
  },
  {
    category: "Logística y Entregas",
    words: ["entrega", "demora", "retraso", "envio", "transporte", "domicilio", "despacho", "transportadora", "fecha de entrega", "pedido no llega"],
  },
  {
    category: "Ensamblaje e Instalación",
    words: ["instalacion", "armado", "ensamblaje", "ensamblar", "montaje", "instalador", "instrucciones de armado"],
  },
  {
    category: "Garantías y Postventa",
    words: ["garantia", "cambio", "reparacion", "devolucion", "falla", "repuesto", "posventa", "servicio tecnico"],
  },
  {
    category: "Diseño y Catálogo",
    words: ["diseno", "catalogo", "modelo", "referencia", "color", "medida", "estilo", "personalizado", "tela disponible", "mas opciones"],
  },
  {
    category: "Ventas y Facturación",
    words: ["precio", "pago", "cuota", "financiacion", "factura", "cobro", "abono", "dinero", "asesoria", "asesor", "vendedor", "atencion", "servicio al cliente", "trato", "amabilidad", "respuesta", "comunicacion", "cotizacion", "compra"],
  },
];

function normalizar(texto) {
  return texto
    .toLocaleLowerCase("es")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Clasificador local para que el panel siga mostrando datos durante el análisis del chatbot. */
export function classifyPqrsfTopic(texto = "") {
  const contenido = normalizar(texto);
  let mejor = { category: "", points: 0 };

  for (const rule of CATEGORY_RULES) {
    const points = rule.words.reduce((total, word) => total + (contenido.includes(word) ? (word.includes(" ") ? 2 : 1) : 0), 0);
    if (points > mejor.points) mejor = { category: rule.category, points };
  }

  return mejor.category;
}
