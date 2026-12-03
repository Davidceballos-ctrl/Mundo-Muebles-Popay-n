import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bar, CartesianGrid, ComposedChart, LabelList, Line, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import { useApp } from "../context/AppContext.jsx";
import Icon from "../components/Icons.jsx";
import ChatbotAnalysisCard from "../components/ChatbotAnalysisCard.jsx";
import { uid } from "../data/initialData.js";
import { classifyPqrsfTopic } from "../utils/pqrsfClassifier.js";
import { useLocalStorage } from "../hooks/useLocalStorage.js";
import { analyzeChatbotBatch } from "../utils/chatbotAnalysis.js";
import {
  buildPqrsfAgentRequest, buildQualitativeAnalysis, makeParetoFromClassifications,
  normalizePqrsfAgentResponse, pqrsfCaseIsOpen, PQRSF_CATEGORIES,
} from "../utils/pqrsfAgent.js";

const TIPOS = ["Petición", "Queja", "Reclamo", "Sugerencia", "Felicitación"];
const FILTROS = [
  { id: "Todos", label: "Todos" },
  { id: "Pendientes", label: "Pendientes" },
  { id: "Solucionada", label: "Solucionadas" },
];
const PARETO_VIEWS = [
  { id: "todos", label: "Todos los casos" },
  { id: "pendientes", label: "Sin resolver" },
];

function categoriaDelCaso(caso) {
  const categoria = caso.categoriaBot || caso.categoria;
  if (PQRSF_CATEGORIES.includes(categoria)) return categoria;
  const categoriaAnterior = {
    "Limpieza de muebles": "Calidad y Materiales",
    "Calidad y estado del producto": "Calidad y Materiales",
    "Atención al cliente": "Ventas y Facturación",
    "Atención y asesoría": "Ventas y Facturación",
    "Entregas e instalación": "Logística y Entregas",
    "Garantía y posventa": "Garantías y Postventa",
    "Disponibilidad": "Diseño y Catálogo",
    "Otros temas": "",
  }[caso.tema];
  return categoriaAnterior || classifyPqrsfTopic(caso.descripcion || "") || "Sin clasificar";
}

function fechaLocal() {
  const hoy = new Date();
  const local = new Date(hoy.getTime() - hoy.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function fechaLegible(valor) {
  if (!valor) return "Fecha sin registrar";
  const fecha = new Date(`${valor.slice(0, 10)}T12:00:00`);
  return new Intl.DateTimeFormat("es-CO", { dateStyle: "medium" }).format(fecha);
}

function estadoTipo(tipo) {
  return tipo === "Queja" ? "warn"
    : tipo === "Reclamo" ? "danger"
    : tipo === "Felicitación" ? "ok"
    : "blue";
}

function codigoTipo(tipo) {
  return { Petición: "P", Queja: "Q", Reclamo: "R", Sugerencia: "S", Felicitación: "F" }[tipo] || "";
}

const firmaDelLote = casos => JSON.stringify(casos.map(({ id, descripcion }) => [id, descripcion]));

export default function PQRSFPage() {
  const { pqrsf = [], setPqrsf, currentUser, toast } = useApp();
  const [analisisGuardado, setAnalisisGuardado] = useLocalStorage("pqrsfAgentAnalysis", {});
  const [tipo, setTipo] = useState("Sugerencia");
  const [nombre, setNombre] = useState(currentUser?.nombre || "");
  const [contacto, setContacto] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [filtro, setFiltro] = useState("Todos");
  const [busqueda, setBusqueda] = useState("");
  const [vistaPareto, setVistaPareto] = useState("todos");
  const [analizando, setAnalizando] = useState(false);
  const [errorChatbot, setErrorChatbot] = useState("");
  const ultimaPeticion = useRef(null);
  const casosAbiertos = useMemo(() => pqrsf.filter(pqrsfCaseIsOpen), [pqrsf]);
  const pendientes = casosAbiertos.length;
  const solucionadas = pqrsf.filter(caso => caso.estado === "Solucionada").length;
  const casosPareto = vistaPareto === "pendientes" ? casosAbiertos : pqrsf;
  const pareto = useMemo(() => makeParetoFromClassifications(
    casosPareto.map(caso => ({ category: categoriaDelCaso(caso) }))
  ), [casosPareto]);
  const analisisActual = analisisGuardado.qualitative?.signature === firmaDelLote(casosAbiertos)
    ? analisisGuardado.qualitative : null;

  const casosVisibles = useMemo(() => {
    const consulta = busqueda.trim().toLocaleLowerCase("es");
    return [...pqrsf]
      .sort((a, b) => (b.creadoEn || b.fecha || "").localeCompare(a.creadoEn || a.fecha || ""))
      .filter(caso => {
        if (filtro === "Pendientes" && !pqrsfCaseIsOpen(caso)) return false;
        if (filtro === "Solucionada" && caso.estado !== "Solucionada") return false;
        if (!consulta) return true;
        return [caso.nombre, caso.tipo, caso.tipoClasificado, caso.categoriaBot, caso.categoria, caso.tema, caso.urgenciaBot, caso.descripcion, caso.id]
          .some(valor => valor?.toLocaleLowerCase("es").includes(consulta));
      });
  }, [pqrsf, filtro, busqueda]);

  async function analizarCasos(casos) {
    ultimaPeticion.current?.abort();
    const lote = casos.filter(pqrsfCaseIsOpen);
    const signature = firmaDelLote(lote);
    const date = new Date().toISOString();
    setErrorChatbot("");
    if (!lote.length) {
      ultimaPeticion.current = null;
      setAnalizando(false);
      setAnalisisGuardado({ qualitative: { signature, date } });
      return;
    }

    const controller = new AbortController();
    ultimaPeticion.current = controller;
    setAnalizando(true);
    const fallback = analyzeChatbotBatch(lote);
    try {
      const response = await fetch("/api/pqrsf-agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPqrsfAgentRequest(lote, "pendientes")),
        signal: controller.signal,
      });
      const rawText = await response.text();
      let raw;
      try { raw = JSON.parse(rawText); } catch { raw = rawText; }
      if (!response.ok) throw new Error(raw?.error || `El chatbot respondió con el estado ${response.status}.`);

      const result = normalizePqrsfAgentResponse(raw);
      if (controller.signal.aborted) return;
      const knownIds = new Set(lote.map(caso => String(caso.id)));
      const byId = new Map(result.classifications.filter(item =>
        knownIds.has(item.id) && item.type && item.category && item.urgency
      ).map(item => [item.id, item]));
      if (byId.size) setPqrsf(prev => prev.map(caso => {
        const clasificacion = byId.get(String(caso.id));
        return clasificacion && pqrsfCaseIsOpen(caso) ? {
          ...caso,
          tipoClasificado: clasificacion.type,
          categoriaBot: clasificacion.category,
          urgenciaBot: clasificacion.urgency,
          fuenteClasificacion: "chatbot",
          clasificadoEn: new Date().toISOString(),
        } : caso;
      }));
      const qualitative = buildQualitativeAnalysis(result.qualitative, lote);
      const useAgent = result.qualitative?.length === 0 || qualitative.findings.length > 0;
      setAnalisisGuardado({ qualitative: { ...(useAgent ? qualitative : fallback), source: useAgent ? "chatbot" : "local", signature, date } });
      if (byId.size !== lote.length) setErrorChatbot("La clasificación del chatbot fue parcial. El Pareto incluye las categorías locales de los casos restantes.");
    } catch (error) {
      if (!controller.signal.aborted) {
        setAnalisisGuardado({ qualitative: { ...fallback, source: "local", signature, date } });
        setErrorChatbot(error.message || "No se pudo conectar con el chatbot PQRSF.");
      }
    } finally {
      if (ultimaPeticion.current === controller) setAnalizando(false);
    }
  }

  function registrarCaso(evento) {
    evento.preventDefault();
    const texto = descripcion.trim();
    if (texto.length < 8) {
      toast("Describe el caso con al menos 8 caracteres.", false);
      return;
    }

    const creadoEn = new Date().toISOString();
    const nuevoCaso = {
      id: uid(),
      tipo,
      nombre: nombre.trim() || currentUser?.nombre || "Sin nombre",
      contacto: contacto.trim(),
      descripcion: texto,
      categoria: classifyPqrsfTopic(texto),
      tipoClasificado: "",
      urgenciaBot: "",
      fuenteClasificacion: "local",
      estado: "Pendiente",
      fecha: fechaLocal(),
      creadoEn,
      recibidoPor: currentUser?.nombre || "",
    };

    const loteActualizado = [...pqrsf, nuevoCaso];
    setPqrsf(loteActualizado);
    setAnalisisGuardado({});
    setDescripcion("");
    setContacto("");
    setTipo("Sugerencia");
    toast("PQRSF registrada. Enviando el lote al chatbot para clasificarlo.");
    void analizarCasos(loteActualizado);
  }

  function marcarSolucionada(id) {
    const loteActualizado = pqrsf.map(caso => caso.id === id
      ? { ...caso, estado: "Solucionada", fechaSolucion: new Date().toISOString(), solucionadaPor: currentUser?.nombre || "" }
      : caso);
    setPqrsf(loteActualizado);
    setAnalisisGuardado({});
    toast("PQRSF marcada como solucionada.");
    void analizarCasos(loteActualizado);
  }

  useEffect(() => {
    if (casosAbiertos.length && !analisisActual) void analizarCasos(casosAbiertos);
    return () => ultimaPeticion.current?.abort();
    // La carga inicial analiza el lote guardado una vez al abrir el módulo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="pq-page">
      <header className="sec-head pq-heading">
        <div>
          <h1 className="sec-title">PQRSF</h1>
          <p className="sec-sub">Recibe, clasifica y da seguimiento a cada solicitud.</p>
        </div>
        <span className="pq-local-note"><Icon n="shield" s={14} /> Guardado en este equipo</span>
      </header>

      <section className="pq-stats" aria-label="Resumen de PQRSF">
        <div className="pq-stat"><span>Total recibidas</span><strong>{pqrsf.length}</strong></div>
        <div className="pq-stat"><span>Pendientes</span><strong>{pendientes}</strong></div>
        <div className="pq-stat"><span>Solucionadas</span><strong>{solucionadas}</strong></div>
      </section>

      <ChatbotAnalysisCard analysis={analisisActual} count={pendientes} error={errorChatbot}
        loading={analizando} onRefresh={() => analizarCasos(casosAbiertos)} />

      <section className="pq-overview">
        <article className="card pq-form-card">
          <div className="card-head">
            <div>
              <div className="card-title">Registrar una PQRSF</div>
              <p className="pq-card-caption">Cuéntanos qué pasó o qué podemos mejorar.</p>
            </div>
            <span className="pq-head-icon"><Icon n="message" s={18} /></span>
          </div>
          <form className="pq-form" onSubmit={registrarCaso}>
            <div className="fg">
              <label htmlFor="pq-tipo">Tipo de solicitud</label>
              <select id="pq-tipo" className="inp sel" value={tipo} onChange={e => setTipo(e.target.value)}>
                {TIPOS.map(opcion => <option key={opcion}>{opcion}</option>)}
              </select>
            </div>
            <div className="f2">
              <div className="fg">
                <label htmlFor="pq-nombre">Nombre</label>
                <input id="pq-nombre" className="inp" value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Nombre de quien reporta" maxLength={80} />
              </div>
              <div className="fg">
                <label htmlFor="pq-contacto">Teléfono o correo <span className="pq-optional">Opcional</span></label>
                <input id="pq-contacto" className="inp" value={contacto} onChange={e => setContacto(e.target.value)} placeholder="Dato de contacto" maxLength={100} />
              </div>
            </div>
            <div className="fg mb0">
              <label htmlFor="pq-descripcion">Descripción</label>
              <textarea id="pq-descripcion" className="inp pq-textarea" value={descripcion} onChange={e => setDescripcion(e.target.value)} placeholder="Escribe la queja, pregunta, reclamo o recomendación…" minLength={8} maxLength={1200} required />
              <div className="pq-description-foot">
                <span>El chatbot clasificará tipo, categoría y urgencia.</span>
                <span>{descripcion.length}/1200</span>
              </div>
            </div>
            <button className="btn btn-brand pq-submit" type="submit"><Icon n="plus" s={16} /> Registrar solicitud</button>
          </form>
        </article>

        <article className="card pq-pareto-card">
          <div className="card-head pq-chart-head">
            <div>
              <div className="card-title">Diagrama de Pareto por categoría</div>
              <p className="pq-card-caption">Cuenta cada caso por categoría, sin separar el tipo PQRSF.</p>
            </div>
            <div className="pq-pareto-controls">
              <div className="pq-filters" role="group" aria-label="Alcance del diagrama de Pareto">
                {PARETO_VIEWS.map(opcion => (
                  <button key={opcion.id} type="button" className={`pq-filter ${vistaPareto === opcion.id ? "active" : ""}`} onClick={() => setVistaPareto(opcion.id)} aria-pressed={vistaPareto === opcion.id}>
                    {opcion.label}{opcion.id === "pendientes" ? ` · ${pendientes}` : ` · ${pqrsf.length}`}
                  </button>
                ))}
              </div>
              {analizando && <span className="pq-ai-pill"><span className="pq-ai-dot working" /> Clasificando</span>}
            </div>
          </div>
          {pareto.length === 0 ? (
            <div className="pq-chart-empty">
              <span className="pq-empty-icon"><Icon n="chart" s={21} /></span>
              <strong>{casosPareto.length ? "Esperando categorías del chatbot" : "No hay solicitudes en este alcance"}</strong>
              <span>{casosPareto.length ? "El diagrama se actualizará cuando el asistente termine el análisis." : "Cambia a todos los casos o registra una solicitud nueva."}</span>
            </div>
          ) : (
            <>
              <div className="pq-chart-wrap" role="img" aria-label={`Diagrama de Pareto con ${casosPareto.length} solicitudes agrupadas en ${pareto.length} categorías`}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={pareto} margin={{ top: 15, right: 12, bottom: 3, left: -14 }}>
                    <CartesianGrid vertical={false} stroke="var(--s-high)" strokeDasharray="3 4" />
                    <XAxis dataKey="category" tick={{ fontSize: 10, fill: "var(--sec)" }} axisLine={false} tickLine={false} interval={0} angle={-18} textAnchor="end" height={55} />
                    <YAxis yAxisId="casos" allowDecimals={false} width={30} tick={{ fontSize: 10, fill: "var(--out)" }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="porcentaje" orientation="right" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={v => `${v}%`} width={38} tick={{ fontSize: 10, fill: "var(--out)" }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(valor, nombre) => nombre === "Acumulado" ? [`${valor}%`, nombre] : [valor, nombre]} contentStyle={{ border: "1px solid var(--s-high)", borderRadius: 10, fontSize: 12 }} />
                    <Bar yAxisId="casos" dataKey="count" name="Solicitudes" fill="#1a56db" radius={[5, 5, 0, 0]} maxBarSize={52}>
                      <LabelList dataKey="count" position="top" fill="var(--on-sv)" fontSize={10} />
                    </Bar>
                    <Line yAxisId="porcentaje" type="monotone" dataKey="cumulative_percentage" name="Acumulado" stroke="#d97706" strokeWidth={2.5} dot={{ r: 3, fill: "#d97706", strokeWidth: 0 }} activeDot={{ r: 5 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <div className="pq-chart-legend" aria-label="Leyenda del gráfico">
                <span><i className="pq-legend-bar" /> Solicitudes</span>
                <span><i className="pq-legend-line" /> Porcentaje acumulado</span>
              </div>
              <div className="pq-chart-summary">{pareto[0].category} reúne {pareto[0].count} de {casosPareto.length} solicitudes ({pareto[0].percentage.toFixed(1)}%).</div>
              <details className="pq-chart-data">
                <summary>Ver datos del Pareto</summary>
                <div className="tw">
                  <table>
                    <thead><tr><th>Categoría</th><th>Solicitudes</th><th>Acumulado</th></tr></thead>
                    <tbody>{pareto.map(item => <tr key={item.category}><td>{item.category}</td><td>{item.count}</td><td>{item.cumulative_percentage.toFixed(1)}%</td></tr>)}</tbody>
                  </table>
                </div>
              </details>
            </>
          )}
        </article>
      </section>

      <section className="card pq-cases-card">
        <div className="card-head pq-cases-head">
          <div>
            <div className="card-title">Solicitudes recibidas <span className="pq-total-pill">{pqrsf.length}</span></div>
            <p className="pq-card-caption">Marca cada caso como solucionado cuando se cierre.</p>
          </div>
          <div className="pq-case-tools">
            <div className="pq-filters" aria-label="Filtrar solicitudes">
              {FILTROS.map(opcion => (
                <button key={opcion.id} type="button" className={`pq-filter ${filtro === opcion.id ? "active" : ""}`} onClick={() => setFiltro(opcion.id)} aria-pressed={filtro === opcion.id}>
                  {opcion.label}{opcion.id === "Pendientes" ? ` · ${pendientes}` : opcion.id === "Solucionada" ? ` · ${solucionadas}` : ""}
                </button>
              ))}
            </div>
            <label className="search-box pq-search">
              <span className="si"><Icon n="search" s={15} /></span>
              <input className="inp" value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar solicitud" aria-label="Buscar solicitud" />
            </label>
          </div>
        </div>

        {casosVisibles.length === 0 ? (
          <div className="pq-list-empty">
            <span className="pq-empty-icon"><Icon n={pqrsf.length ? "search" : "message"} s={20} /></span>
            <strong>{pqrsf.length ? "No hay solicitudes para este filtro" : "Todavía no hay solicitudes"}</strong>
            <span>{pqrsf.length ? "Prueba con otro estado o cambia la búsqueda." : "Usa el formulario para registrar la primera."}</span>
          </div>
        ) : (
          <div className="pq-case-list">
            {casosVisibles.map(caso => (
              <article className="pq-case" key={caso.id}>
                <div className="pq-case-main">
                  <div className="pq-case-topline">
                    <span className={`bg bg-${estadoTipo(caso.tipoClasificado || caso.tipo)}`} title={caso.tipo ? `Tipo reportado: ${caso.tipo}` : undefined}>
                      {codigoTipo(caso.tipoClasificado || caso.tipo)} · {caso.tipoClasificado || caso.tipo}
                    </span>
                    <span className={`pq-case-status ${caso.estado === "Solucionada" ? "resolved" : "pending"}`}>
                      <i /> {caso.estado === "Solucionada" ? "Solucionada" : "Pendiente"}
                    </span>
                    <span className="pq-case-date">{fechaLegible(caso.fecha)}</span>
                  </div>
                  <p className="pq-case-description">{caso.descripcion}</p>
                  <div className="pq-case-meta">
                    <span>{caso.nombre || "Sin nombre"}</span>
                    {caso.contacto && <span>{caso.contacto}</span>}
                    <span className="pq-topic"><Icon n="tag" s={12} /> {categoriaDelCaso(caso) || "Pendiente de análisis"}</span>
                    <span className={`pq-urgency ${caso.urgenciaBot ? `urgency-${caso.urgenciaBot.toLocaleLowerCase("es")}` : ""}`}>
                      Urgencia: {caso.urgenciaBot || "Pendiente"}
                    </span>
                  </div>
                  {caso.estado === "Solucionada" && caso.solucionadaPor && (
                    <p className="pq-resolved-by">Cerrada por {caso.solucionadaPor}{caso.fechaSolucion ? ` · ${fechaLegible(caso.fechaSolucion)}` : ""}</p>
                  )}
                </div>
                {caso.estado !== "Solucionada" && (
                  <button className="btn btn-ok pq-resolve" type="button" onClick={() => marcarSolucionada(caso.id)}>
                    <Icon n="check" s={15} /> Marcar solucionada
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
