import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";
import { uid } from "../data/initialData.js";
import { today, fmt, fmtN } from "../utils/format.js";
import Icon from "../components/Icons.jsx";
import Modal from "../components/Modal.jsx";
import Confirm from "../components/Confirm.jsx";
import { calendarDay, isPurchaseReceived } from "../utils/reorderPoint.js";
import { deleteFromSupabase } from "../utils/storage.js";

const EMPTY = () => ({ fecha: today(), fechaPedido: "", estado: "Recibida", proveedor: "", productoNombre: "", productoId: "", varianteId: "", cantidad: "", precioUnit: "" });

export default function PurchasesPage() {
  const { purchases, setPurchases, providers, products, setProducts, toast } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const reorder = location.state?.reorder;
  const [form, setForm] = useState(() => {
    const product = products.find(p => p.id === reorder?.productoId);
    if (!product?.variantes.some(v => v.id === reorder?.varianteId)) return EMPTY();
    return { ...EMPTY(), ...reorder, fecha: "", fechaPedido: today(), estado: "Pendiente",
      proveedor: reorder.proveedor ?? "", productoNombre: product.nombre };
  });
  const [modal, setModal]   = useState(Boolean(form.productoId));
  const [editId, setEditId] = useState(null);
  const [delId, setDelId]   = useState(null);

  useEffect(() => {
    if (reorder) navigate(location.pathname, { replace: true, state: null });
  }, [reorder, location.pathname, navigate]);

  const s = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const received = isPurchaseReceived(form);
  const total       = (Number(form.cantidad) || 0) * (Number(form.precioUnit) || 0);
  const grandTotal  = purchases.filter(isPurchaseReceived).reduce((a, p) => a + p.cantidad * p.precioUnit, 0);
  const selProd     = products.find(p => p.id === form.productoId);

  const openAdd  = () => { setForm(EMPTY()); setEditId(null); setModal(true); };
  const openEdit = (p) => {
    setForm({ ...EMPTY(), ...p, productoNombre: p.productoNombre || p.producto || "" });
    setEditId(p.id);
    setModal(true);
  };

  const save = () => {
    const qty = Number(form.cantidad);
    if (!form.proveedor || !form.productoNombre || !Number.isInteger(qty) || qty < 1 ||
        !Number.isFinite(calendarDay(received ? form.fecha : form.fechaPedido))) {
      toast("Completa los campos requeridos", false);
      return;
    }
    if (received && form.fechaPedido && !(calendarDay(form.fechaPedido) <= calendarDay(form.fecha))) {
      toast("La fecha de pedido debe ser anterior o igual a la recepción", false);
      return;
    }
    const previous = editId ? purchases.find(p => p.id === editId) : null;

    const newP = { ...form, fecha: received ? form.fecha : "", id: editId || uid(), cantidad: qty, precioUnit: Number(form.precioUnit) };
    setPurchases(editId ? purchases.map(p => p.id === editId ? newP : p) : [...purchases, newP]);

    if ((received && form.varianteId) || (previous?.varianteId && isPurchaseReceived(previous))) setProducts(products.map(p => {
      if (p.id !== form.productoId && p.id !== previous?.productoId) return p;
      return { ...p, variantes: p.variantes.map(v => {
        const added = received && p.id === form.productoId && v.id === form.varianteId ? qty : 0;
        const removed = previous && isPurchaseReceived(previous) &&
          p.id === previous.productoId && v.id === previous.varianteId ? Number(previous.cantidad) : 0;
        const delta = added - removed;
        if (!delta) return v;
        return {
          ...v,
          stock: Math.max(0, v.stock + delta),
          kardex: [...(v.kardex || []), {
            id: uid(), fecha: today(), tipo: "Entrada", cantidad: delta,
            obs: `${editId ? "Corrección" : "Compra"} — ${form.proveedor}`,
          }],
        };
      }) };
    }));
    setModal(false);
    toast(received ? "Recepción guardada" : "Orden de compra guardada");
  };

  const handleDel = (id) => {
    const p = purchases.find(x => x.id === id);
    // Revertir stock si tenía variante
    if (p?.productoId && p?.varianteId && isPurchaseReceived(p)) {
      setProducts(products.map(prod => prod.id !== p.productoId ? prod : {
        ...prod,
        variantes: prod.variantes.map(v => v.id !== p.varianteId ? v : {
          ...v,
          stock:  Math.max(0, v.stock - p.cantidad),
          kardex: [...(v.kardex || []), { id: uid(), fecha: today(), tipo: "Salida", cantidad: p.cantidad, obs: `Anulación compra — ${p.proveedor}` }],
        }),
      }));
    }
    setPurchases(purchases.filter(x => x.id !== id));
    void deleteFromSupabase("purchases", id);
    setDelId(null);
    toast("Registro de compra eliminado");
  };

  return (
    <div>
      <div className="sec-head">
        <div><h2 className="sec-title">Compras</h2><p className="sec-sub">Órdenes de compra · {purchases.length} registros</p></div>
        <button className="btn btn-wood" onClick={openAdd}><Icon n="plus" />Nueva compra</button>
      </div>

      <div className="card">
        <div className="tw">
          <table>
            <thead><tr><th>Fecha</th><th>Estado</th><th>Proveedor</th><th>Producto</th><th>Cantidad</th><th>Precio Unit.</th><th>Total</th><th>Acciones</th></tr></thead>
            <tbody>
              {purchases.length === 0
                ? <tr><td colSpan={8}><div className="empty"><Icon n="tag" s={40} /><p>Sin compras registradas</p></div></td></tr>
                : purchases.map(p => (
                  <tr key={p.id}>
                    <td style={{ fontSize: ".81rem", fontVariantNumeric: "tabular-nums" }}>{p.fecha || p.fechaPedido}</td>
                    <td><span className={`bg ${isPurchaseReceived(p) ? "bg-ok" : "bg-amber"}`}>{isPurchaseReceived(p) ? "Recibida" : "Pendiente"}</span></td>
                    <td style={{ fontWeight: 500 }}>{p.proveedor}</td>
                    <td>{p.productoNombre || p.producto}</td>
                    <td>{fmtN(p.cantidad)} uds</td>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(p.precioUnit)}</td>
                    <td style={{ fontWeight: 700, color: "var(--p)", fontVariantNumeric: "tabular-nums" }}>{fmt(p.cantidad * p.precioUnit)}</td>
                    <td>
                      <div style={{ display: "flex", gap: 5 }}>
                        <button className="btn btn-outline btn-sm btn-icon" aria-label="Editar compra" onClick={() => openEdit(p)}><Icon n="edit" /></button>
                        <button className="btn btn-ghost-danger btn-sm btn-icon" aria-label="Eliminar compra" onClick={() => setDelId(p.id)}><Icon n="trash" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {purchases.length > 0 && <div className="card-sum"><span>Total comprado: <strong>{fmt(grandTotal)}</strong></span></div>}
      </div>

      <Modal open={modal} onClose={() => setModal(false)} title={editId ? "Editar compra" : received ? "Registrar compra" : "Generar orden de compra"}
        footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancelar</button><button className="btn btn-wood" onClick={save}><Icon n="save" />Guardar</button></>}>
        <div className="f2">
          <label className="fg"><span className="flabel">Estado</span>
            <select className="inp sel" value={form.estado}
              onChange={e => setForm(f => ({ ...f, estado: e.target.value, fecha: f.fecha || today() }))}>
              <option>Recibida</option><option>Pendiente</option>
            </select>
          </label>
          <label className="fg"><span className="flabel">Fecha de pedido{received ? "" : " *"}</span>
            <input className="inp" type="date" max={received ? form.fecha : undefined} value={form.fechaPedido}
              onChange={e => s("fechaPedido", e.target.value)} />
          </label>
          {received && <label className="fg"><span className="flabel">Fecha de recepción *</span>
            <input className="inp" type="date" value={form.fecha} onChange={e => s("fecha", e.target.value)} />
          </label>}
          <div className="fg"><label>Proveedor *</label>
            <select className="inp sel" value={form.proveedor} onChange={e => s("proveedor", e.target.value)}>
              <option value="">Seleccionar...</option>
              {form.proveedor && !providers.some(p => p.nombre === form.proveedor) && <option>{form.proveedor}</option>}
              {providers.map(p => <option key={p.id}>{p.nombre}</option>)}
            </select>
          </div>
          <div className="fg" style={{ gridColumn: "1/-1" }}><label>Producto *</label>
            <select className="inp sel" value={form.productoId}
              onChange={e => { const p = products.find(x => x.id === e.target.value); s("productoId", e.target.value); s("productoNombre", p?.nombre || ""); s("varianteId", ""); }}>
              <option value="">Seleccionar producto...</option>
              {products.map(p => <option key={p.id} value={p.id}>{p.nombre} ({p.categoria})</option>)}
            </select>
          </div>
          {selProd && (
            <div className="fg" style={{ gridColumn: "1/-1" }}><label>Variante / Medida</label>
              <select className="inp sel" value={form.varianteId} onChange={e => s("varianteId", e.target.value)}>
                <option value="">Sin variante específica</option>
                {selProd.variantes.map(v => <option key={v.id} value={v.id}>{v.medida} (Stock actual: {v.stock})</option>)}
              </select>
            </div>
          )}
          <div className="fg"><label>Cantidad *</label><input className="inp" type="number" min="1" value={form.cantidad} onChange={e => s("cantidad", e.target.value)} /></div>
          <div className="fg"><label>Precio unitario (COP)</label><input className="inp" type="number" min="0" value={form.precioUnit} onChange={e => s("precioUnit", e.target.value)} /></div>
        </div>
        <div style={{ textAlign: "right", marginTop: 4, fontSize: "1rem", fontWeight: 700, color: "var(--p)" }}>Total: {fmt(total)}</div>
      </Modal>

      <Confirm open={!!delId}
        msg="¿Eliminar esta compra? Si ya fue recibida, se revertirá el stock de la variante vinculada."
        onOk={() => handleDel(delId)} onCancel={() => setDelId(null)} />
    </div>
  );
}
