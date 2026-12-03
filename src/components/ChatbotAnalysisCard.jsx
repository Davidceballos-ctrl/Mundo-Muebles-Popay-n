import Icon from "./Icons.jsx";

export default function ChatbotAnalysisCard({ analysis, count, error, loading, onRefresh }) {
  return (
    <section className="card dashboard-analysis" aria-labelledby="chatbot-analysis-title">
      <div className="card-head dashboard-analysis-head">
        <div>
          <h2 id="chatbot-analysis-title" className="card-title">Análisis ejecutivo del chatbot</h2>
          <p className="sec-sub">Problemas y acciones para las solicitudes abiertas o pendientes.</p>
        </div>
        <button className="btn btn-outline btn-sm" disabled={!count || loading} onClick={onRefresh}>
          <Icon n="refresh" s={14} />{loading ? "Analizando…" : "Actualizar análisis"}
        </button>
      </div>
      <div className="dashboard-analysis-body">
        {error && <p className="dashboard-analysis-error" role="alert">{error}</p>}
        <div aria-live="polite" aria-busy={loading}>
          {count === 0 && <p>No hay solicitudes abiertas o pendientes.</p>}
          {count > 0 && !analysis && !loading && <p>Selecciona «Actualizar análisis» para revisar las solicitudes pendientes.</p>}
          {analysis && count > 0 && (
            <div className="dashboard-analysis-grid">
              <div>
                <h3>Hallazgos Cualitativos (No Resueltos)</h3>
                {analysis.findings.length > 0 ? (
                  <ul className="dashboard-analysis-list">
                    {analysis.findings.map(({ id, title, diagnosis, evidence, components }) => (
                      <li key={id}>
                        <strong>{title}</strong>
                        <p>{evidence.length === 1 ? "Caso individual" : "Patrón recurrente"}. {diagnosis}</p>
                        {components?.length > 0 && <p>Componentes reportados · {components.join(", ")}</p>}
                        <details>
                          <summary>Ver evidencia ({evidence.length})</summary>
                          <ul>{evidence.map(item => <li key={item.id}>#{item.id} · «{item.excerpt}»</li>)}</ul>
                        </details>
                      </li>
                    ))}
                  </ul>
                ) : <p>No se identificaron hallazgos respaldados por los mensajes.</p>}
              </div>
              <div>
                <h3>Plan de Acción Sugerido</h3>
                <ul className="dashboard-analysis-list">
                  {analysis.actions.map(({ id, title, action }) => (
                    <li key={id}><strong>{title}</strong><p>{action}</p></li>
                  ))}
                  {analysis.review.length > 0 && (
                    <li>
                      <strong>Revisar casos sin diagnóstico</strong>
                      <p>Leer el mensaje completo y confirmar con el cliente el producto, pedido o incidente antes de asignar el caso.</p>
                      <details>
                        <summary>Ver casos ({analysis.review.length})</summary>
                        <ul>{analysis.review.map(item => <li key={item.id}>#{item.id} · {item.message || "Sin mensaje"}</li>)}</ul>
                      </details>
                    </li>
                  )}
                </ul>
              </div>
            </div>
          )}
          <p className="sec-sub">Último análisis: {analysis ? new Date(analysis.date).toLocaleString("es-CO", { timeZone: "America/Bogota" }) : "—"}
            {analysis?.source === "local" && " · Análisis local de respaldo"}
          </p>
        </div>
      </div>
    </section>
  );
}
