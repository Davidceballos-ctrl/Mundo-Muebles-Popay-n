import { pqrsfCaseIsOpen } from "./pqrsfAgent.js";

const normalize = text => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const componentNames = [
  ["Tornillos", /\btornillos?\b/],
  ["Bisagras", /\bbisagras?\b/],
  ["Patas", /\bpatas?\b/],
  ["Herrajes", /\bherrajes?\b/],
  ["Perforaciones", /\bperforacion(?:es)?\b/],
];

const themes = [
  {
    id: "delivery", title: "Incumplimiento de entregas",
    matches: /\b(?:demor\w*|retras\w*|no (?:ha llegado|llego|han entregado|entregaron|me llego|me han entregado)|incumpl\w*|sin entreg\w*)\b/,
    context: /\b(?:entreg\w*|pedido\w*|envio\w*|despach\w*|transport\w*|guia\w*|lleg\w*)\b/,
    diagnosis: "Los clientes reportan pedidos sin recibir o fuera del plazo. Revisa la fecha prometida, el despacho y la última actualización de la guía para localizar el punto de demora.",
    action: "Logística: revisar a diario los pedidos vencidos, asignar un responsable a cada uno y enviar seguimiento automático al cliente al superar tres días de retraso.",
  },
  {
    id: "parts", title: "Piezas faltantes o defectos de ensamblaje",
    matches: /\b(?:falt\w*|rot\w*|danad\w*|flojo\w*|no (?:encaj\w*|ajust\w*|coincid\w*)|incompatib\w*|incomplet\w*|defect\w*)\b/,
    context: /\b(?:tornillo\w*|pieza\w*|herrajes?|bisagra\w*|pata\w*|ensambl\w*|armado|instalacion|perforacion\w*)\b/,
    diagnosis: "Los mensajes describen piezas faltantes, dañadas o incompatibles. Contrasta el componente reportado con la referencia y la lista de empaque para verificar si el problema se origina en el surtido, el diseño o el montaje.",
    action: "Calidad: registrar la pieza y el modelo en cada caso, comparar con la lista de materiales y verificar los kits antes del despacho. Gestionar el repuesto de los casos abiertos.",
  },
  {
    id: "stock", title: "Disponibilidad del catálogo",
    matches: /\b(?:agotad\w*|sin (?:stock|existencias|inventario|disponibilidad)|no (?:hay|tienen) (?:stock|existencias|unidades)|no (?:esta|estan) disponible\w*|falta (?:de )?stock)\b/,
    diagnosis: "Los clientes describen referencias que no pueden comprar por disponibilidad. Verifica si se trata de un faltante físico o de una diferencia entre el catálogo y el inventario.",
    action: "Inventario y ventas: conciliar las referencias reportadas con sus existencias, actualizar su disponibilidad en el catálogo y ofrecer fecha de reposición o una alternativa concreta.",
  },
  {
    id: "billing", title: "Facturación y cobros",
    matches: /\b(?:error\w*|incorrect\w*|mal|duplic\w*|no (?:recib\w*|envi\w*|llego|coincid\w*)|no me (?:llego|envi\w*)|mayor|diferent\w*|de mas|dos veces|sin factura)\b/,
    context: /\b(?:factur\w*|cobr\w*|pag\w*|precio\w*|recibo\w*|duplic\w*)\b/,
    diagnosis: "Los mensajes describen discrepancias de cobro, datos incorrectos o documentos pendientes. Concilia la factura con el pedido y el pago para ubicar la diferencia.",
    action: "Facturación: comparar pedido, factura y comprobante de pago; corregir la diferencia documentada y enviar al cliente el comprobante correspondiente.",
  },
  {
    id: "damage", title: "Daños o deterioro del producto",
    matches: /\b(?:rayad\w*|golpead\w*|manchad\w*|abollad\w*|quebrad\w*|humedad|descosid\w*|roto|rota)\b/,
    diagnosis: "Se reportan daños visibles. Comprueba cuándo se detectaron y contrasta el estado de entrega con las fotos de empaque o inspección para identificar dónde ocurrieron.",
    action: "Calidad y logística: pedir fotos del daño y del embalaje, revisar el registro de despacho y definir reparación, cambio o reposición según la inspección.",
  },
  {
    id: "support", title: "Casos sin seguimiento",
    matches: /\b(?:no (?:me )?(?:respond\w*|contest\w*|atiend\w*)|sin (?:respuesta|seguimiento)|nadie (?:me )?(?:respond\w*|contest\w*))\b/,
    diagnosis: "Los clientes describen contactos previos sin respuesta. Revisa si los casos quedaron sin asignar o si hubo un traspaso sin confirmación.",
    action: "Servicio al cliente: asignar responsable y fecha de próxima respuesta a cada caso, y revisar diariamente la cola de casos vencidos.",
  },
];

export function analyzeChatbotBatch(cases) {
  const findings = themes.map(theme => ({ ...theme, evidence: [] }));
  const review = [];
  for (const ticket of cases) {
    if (!pqrsfCaseIsOpen(ticket)) continue;
    const message = ticket.descripcion ?? "";
    const excerpts = message.match(/[^.!?\n]+[.!?]*/g)?.map(part => part.trim()).filter(Boolean) ?? [];
    let matched = false;
    for (const finding of findings) {
      const excerpt = excerpts.find(part => {
        const text = normalize(part);
        return finding.matches.test(text) && (!finding.context || finding.context.test(text));
      });
      if (!excerpt) continue;
      finding.evidence.push({ id: ticket.id, excerpt });
      matched = true;
    }
    if (!matched) review.push({ id: ticket.id, message: message.trim() });
  }
  const supported = findings.filter(finding => finding.evidence.length)
    .sort((a, b) => b.evidence.length - a.evidence.length);
  return {
    findings: supported.map(({ id, title, diagnosis, evidence }) => ({
      id, title, diagnosis, evidence,
      components: id === "parts" ? componentNames.filter(([, pattern]) =>
        evidence.some(({ excerpt }) => pattern.test(normalize(excerpt)))).map(([name]) => name) : [],
    })),
    actions: supported.map(({ id, title, action }) => ({ id, title, action })),
    review,
  };
}
