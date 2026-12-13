import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Modal,
} from "react-native";
import { useInventory } from "../context/InventoryContext";
import { useAuth } from "../context/AuthContext";
import {
  ArrowLeft,
  Search,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Layers,
  FileSpreadsheet,
  Package,
  ShieldCheck,
  Info,
  Clock,
  Utensils,
  ExternalLink,
  Filter,
} from "lucide-react";

/**
 * Normaliza cadenas de texto eliminando diacríticos, mayúsculas,
 * caracteres no alfanuméricos y espacios redundantes.
 */
function normalizeText(str) {
  if (!str) return "";
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export default function ManageIngredientsScreen({ onBack }) {
  const { user } = useAuth();
  const { inventory = [], purchases = [], recipes = [] } = useInventory();

  // 1. Doble verificación estricta de seguridad
  const userEmail = (user?.email || "").toLowerCase().trim();
  const isEduardo = userEmail === "abadedu38@gmail.com";

  const [activeTab, setActiveTab] = useState("duplicados"); // 'duplicados' | 'todos' | 'activos' | 'inactivos'
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSupplier, setSelectedSupplier] = useState("TODOS");
  const [selectedItemDetail, setSelectedItemDetail] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  // Lista de proveedores únicos para el filtro
  const suppliersList = useMemo(() => {
    const set = new Set();
    inventory.forEach((i) => {
      if (i.supplier && i.supplier.trim()) {
        set.add(i.supplier.trim().toUpperCase());
      }
    });
    return ["TODOS", ...Array.from(set).sort()];
  }, [inventory]);

  // Mapa de relaciones con Pedidos
  // { ingredientId: { pendingCount, allCount, orders: [] } }
  const purchaseRelations = useMemo(() => {
    const map = {};
    purchases.forEach((order) => {
      const isPending =
        (order.status || "").toLowerCase().includes("pend") ||
        (order.status || "").toLowerCase().includes("parc");

      (order.items || []).forEach((item) => {
        const id = item.ingredientId ? String(item.ingredientId) : null;
        if (!id) return;
        if (!map[id]) {
          map[id] = { pendingCount: 0, allCount: 0, orders: [] };
        }
        map[id].allCount += 1;
        if (isPending) {
          map[id].pendingCount += 1;
        }
        map[id].orders.push({
          orderId: order.id,
          date: order.date,
          status: order.status,
          supplier: order.supplier,
          orderedQty: item.orderedQty,
          receivedQty: item.receivedQty,
          unit: item.unit,
        });
      });
    });
    return map;
  }, [purchases]);

  // Mapa de relaciones con Recetas / Fichas Técnicas
  // { ingredientId: [recipeNames] }
  const recipeRelations = useMemo(() => {
    const map = {};
    recipes.forEach((rec) => {
      (rec.ingredients || []).forEach((ing) => {
        const id = ing.ingredientId ? String(ing.ingredientId) : null;
        if (!id) return;
        if (!map[id]) map[id] = [];
        map[id].push({
          recipeId: rec.id,
          name: rec.name,
          qty: ing.quantity,
          unit: ing.unit,
        });
      });
    });
    return map;
  }, [recipes]);

  // Detección y agrupación de duplicados
  const { duplicateGroups, allGroupedItems, duplicateStats } = useMemo(() => {
    const groups = {};

    inventory.forEach((item) => {
      const normName = normalizeText(item.name);
      const normSupplier = normalizeText(item.supplier || "SIN_PROVEEDOR");
      const groupKey = `${normName}:::${normSupplier}`;

      if (!groups[groupKey]) {
        groups[groupKey] = {
          key: groupKey,
          canonicalName: item.name.trim(),
          canonicalSupplier: item.supplier ? item.supplier.trim().toUpperCase() : "SIN PROVEEDOR",
          items: [],
        };
      }
      groups[groupKey].items.push(item);
    });

    const dupList = [];
    let totalDupItemsCount = 0;

    Object.values(groups).forEach((group) => {
      if (group.items.length > 1) {
        dupList.push(group);
        totalDupItemsCount += group.items.length;
      }
    });

    // Ordenar grupos duplicados por cantidad de copias descendente
    dupList.sort((a, b) => b.items.length - a.items.length);

    return {
      duplicateGroups: dupList,
      allGroupedItems: Object.values(groups),
      duplicateStats: {
        groupsCount: dupList.length,
        itemsCount: totalDupItemsCount,
      },
    };
  }, [inventory]);

  // Filtrado de la lista según búsqueda, proveedor y pestaña activa
  const filteredData = useMemo(() => {
    const q = normalizeText(searchQuery);

    if (activeTab === "duplicados") {
      return duplicateGroups.filter((group) => {
        const matchSearch =
          !q ||
          normalizeText(group.canonicalName).includes(q) ||
          normalizeText(group.canonicalSupplier).includes(q) ||
          group.items.some((i) => i.id.toLowerCase().includes(q));

        const matchSupplier =
          selectedSupplier === "TODOS" ||
          group.canonicalSupplier === selectedSupplier;

        return matchSearch && matchSupplier;
      });
    }

    // Pestañas 'todos', 'activos', 'inactivos'
    return inventory.filter((item) => {
      const status = item.status || "active";
      if (activeTab === "activos" && status === "inactive") return false;
      if (activeTab === "inactivos" && status !== "inactive") return false;

      const matchSupplier =
        selectedSupplier === "TODOS" ||
        (item.supplier || "").trim().toUpperCase() === selectedSupplier;

      if (!matchSupplier) return false;

      if (!q) return true;

      const normName = normalizeText(item.name);
      const normSup = normalizeText(item.supplier);
      const idMatch = (item.id || "").toLowerCase().includes(q);

      return normName.includes(q) || normSup.includes(q) || idMatch;
    });
  }, [activeTab, duplicateGroups, inventory, searchQuery, selectedSupplier]);

  const handleCopyId = (id) => {
    try {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(id);
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 2000);
      }
    } catch (e) {
      console.warn("No se pudo copiar el ID:", e);
    }
  };

  // Bloqueo de acceso si no es Eduardo
  if (!isEduardo) {
    return (
      <View style={styles.restrictedContainer}>
        <View style={styles.restrictedCard}>
          <AlertTriangle size={48} color="#ef4444" style={{ marginBottom: 12 }} />
          <Text style={styles.restrictedTitle}>Acceso Restringido</Text>
          <Text style={styles.restrictedText}>
            La herramienta «Administrar Insumos» es de uso exclusivo para la cuenta de auditoría de Eduardo Abad.
          </Text>
          <TouchableOpacity style={styles.restrictedBackBtn} onPress={onBack}>
            <Text style={styles.restrictedBackBtnText}>Volver a Inventario</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Barra de cabecera con botón de retorno */}
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity style={styles.backBtn} onPress={onBack}>
            <ArrowLeft size={18} color="#0038A8" style={{ marginRight: 6 }} />
            <Text style={styles.backBtnText}>Volver a Inventario</Text>
          </TouchableOpacity>

          <View style={styles.securityBadge}>
            <ShieldCheck size={14} color="#047857" style={{ marginRight: 4 }} />
            <Text style={styles.securityBadgeText}>Auditoría Eduardo Abad</Text>
          </View>
        </View>

        <Text style={styles.title}>Administración de Insumos</Text>
        <Text style={styles.subtitle}>
          Herramienta de diagnóstico de catálogo, relaciones de pedidos y detección de duplicados.
        </Text>

        {/* Banner de protección y modo seguro */}
        <View style={styles.auditBanner}>
          <Info size={16} color="#0284c7" style={{ marginRight: 8, flexShrink: 0, marginTop: 2 }} />
          <Text style={styles.auditBannerText}>
            <Text style={{ fontWeight: "bold" }}>Fase 1 (Modo Seguro / Solo Lectura):</Text> No realiza
            modificaciones ni eliminaciones en Firestore. Permite auditar qué pedidos o recetas dependen de cada registro antes de cualquier acción.
          </Text>
        </View>
      </View>

      {/* Controles: Pestañas */}
      <View style={styles.tabsRow}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === "duplicados" && styles.tabButtonActive]}
          onPress={() => setActiveTab("duplicados")}
        >
          <Layers size={16} color={activeTab === "duplicados" ? "#ffffff" : "#475569"} style={{ marginRight: 6 }} />
          <Text style={[styles.tabText, activeTab === "duplicados" && styles.tabTextActive]}>
            Posibles Duplicados ({duplicateStats.groupsCount})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === "todos" && styles.tabButtonActive]}
          onPress={() => setActiveTab("todos")}
        >
          <Package size={16} color={activeTab === "todos" ? "#ffffff" : "#475569"} style={{ marginRight: 6 }} />
          <Text style={[styles.tabText, activeTab === "todos" && styles.tabTextActive]}>
            Todos ({inventory.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === "activos" && styles.tabButtonActive]}
          onPress={() => setActiveTab("activos")}
        >
          <CheckCircle2 size={16} color={activeTab === "activos" ? "#ffffff" : "#475569"} style={{ marginRight: 6 }} />
          <Text style={[styles.tabText, activeTab === "activos" && styles.tabTextActive]}>
            Activos ({inventory.filter((i) => i.status !== "inactive").length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === "inactivos" && styles.tabButtonActive]}
          onPress={() => setActiveTab("inactivos")}
        >
          <Clock size={16} color={activeTab === "inactivos" ? "#ffffff" : "#475569"} style={{ marginRight: 6 }} />
          <Text style={[styles.tabText, activeTab === "inactivos" && styles.tabTextActive]}>
            Inactivos ({inventory.filter((i) => i.status === "inactive").length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Controles de Búsqueda y Proveedor */}
      <View style={styles.filtersBar}>
        <View style={styles.searchBox}>
          <Search size={16} color="#94a3b8" style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Buscar por nombre, proveedor o ID exacto..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholderTextColor="#94a3b8"
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery("")}>
              <Text style={{ color: "#94a3b8", fontSize: 13, paddingHorizontal: 6 }}>✕</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.supplierFilterBox}>
          <Filter size={14} color="#64748b" style={{ marginRight: 6 }} />
          <select
            value={selectedSupplier}
            onChange={(e) => setSelectedSupplier(e.target.value)}
            style={{
              border: "1px solid #cbd5e1",
              borderRadius: "8px",
              padding: "8px 12px",
              fontSize: "13px",
              backgroundColor: "#ffffff",
              color: "#1e293b",
              fontWeight: "500",
              outline: "none",
              cursor: "pointer",
            }}
          >
            {suppliersList.map((sup) => (
              <option key={sup} value={sup}>
                {sup === "TODOS" ? "Todos los Proveedores" : sup}
              </option>
            ))}
          </select>
        </View>
      </View>

      {/* Lista Principal de Contenido */}
      <ScrollView style={styles.contentScroll} contentContainerStyle={styles.contentContainer}>
        {activeTab === "duplicados" ? (
          // Vista agrupada de duplicados
          <View>
            <View style={styles.statsSummaryCard}>
              <View style={styles.statSummaryCol}>
                <Text style={styles.statSummaryNumber}>{duplicateStats.groupsCount}</Text>
                <Text style={styles.statSummaryLabel}>Grupos con nombres repetidos</Text>
              </View>
              <View style={styles.statSummaryDivider} />
              <View style={styles.statSummaryCol}>
                <Text style={styles.statSummaryNumber}>{duplicateStats.itemsCount}</Text>
                <Text style={styles.statSummaryLabel}>Documentos involucrados</Text>
              </View>
              <View style={styles.statSummaryDivider} />
              <View style={styles.statSummaryCol}>
                <Text style={styles.statSummaryLabel}>Regla de agrupación:</Text>
                <Text style={{ fontSize: 11, color: "#475569", marginTop: 2 }}>
                  Nombre idéntico (sin tildes ni espacios extras) + Mismo Proveedor
                </Text>
              </View>
            </View>

            {filteredData.length === 0 ? (
              <View style={styles.emptyState}>
                <CheckCircle2 size={36} color="#10b981" style={{ marginBottom: 8 }} />
                <Text style={styles.emptyStateTitle}>No se encontraron duplicados</Text>
                <Text style={styles.emptyStateText}>
                  {searchQuery || selectedSupplier !== "TODOS"
                    ? "No hay duplicados que coincidan con los filtros de búsqueda."
                    : "No existen productos repetidos en el catálogo bajo estos criterios."}
                </Text>
              </View>
            ) : (
              filteredData.map((group) => {
                // Comprobar si algún item del grupo tiene pedidos pendientes
                const hasPendingInGroup = group.items.some((item) => {
                  const rel = purchaseRelations[String(item.id)];
                  return rel && rel.pendingCount > 0;
                });

                return (
                  <View key={group.key} style={styles.duplicateGroupCard}>
                    <View style={styles.duplicateGroupHeader}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <Text style={styles.duplicateGroupName}>{group.canonicalName}</Text>
                          <View style={styles.copiesBadge}>
                            <Text style={styles.copiesBadgeText}>{group.items.length} registros</Text>
                          </View>
                          {hasPendingInGroup && (
                            <View style={styles.pendingAlertBadge}>
                              <AlertTriangle size={12} color="#b45309" style={{ marginRight: 4 }} />
                              <Text style={styles.pendingAlertBadgeText}>Tiene pedidos pendientes</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.duplicateGroupSupplier}>
                          Proveedor: <Text style={{ fontWeight: "600" }}>{group.canonicalSupplier}</Text>
                        </Text>
                      </View>
                    </View>

                    {/* Lista de instancias del insumo en este grupo */}
                    <View style={styles.duplicateItemsList}>
                      {group.items.map((item, idx) => {
                        const relPurchases = purchaseRelations[String(item.id)] || { pendingCount: 0, allCount: 0 };
                        const relRecipes = recipeRelations[String(item.id)] || [];
                        const hasTrailingSpace = item.name && (item.name.startsWith(" ") || item.name.endsWith(" "));

                        return (
                          <View
                            key={item.id}
                            style={[
                              styles.subItemRow,
                              relPurchases.pendingCount > 0 && styles.subItemRowHighlighted,
                            ]}
                          >
                            <View style={{ flex: 1 }}>
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                                <Text style={styles.subItemIndex}>#{idx + 1}</Text>
                                
                                {/* Document ID en monospace con copia */}
                                <TouchableOpacity
                                  style={styles.idBadge}
                                  onPress={() => handleCopyId(item.id)}
                                  title="Clic para copiar ID"
                                >
                                  <Text style={styles.idBadgeText}>{item.id}</Text>
                                  <Copy size={12} color={copiedId === item.id ? "#10b981" : "#64748b"} style={{ marginLeft: 4 }} />
                                </TouchableOpacity>

                                {hasTrailingSpace && (
                                  <View style={styles.warningTag}>
                                    <Text style={styles.warningTagText}>Espacio invisible en nombre</Text>
                                  </View>
                                )}

                                {item.status === "inactive" && (
                                  <View style={styles.inactiveTag}>
                                    <Text style={styles.inactiveTagText}>Inactivo</Text>
                                  </View>
                                )}
                              </View>

                              {/* Datos técnicos */}
                              <View style={styles.itemMetaRow}>
                                <Text style={styles.itemMetaText}>
                                  Stock: <Text style={{ fontWeight: "bold" }}>{item.currentStock || 0} {item.unit}</Text>
                                </Text>
                                <Text style={styles.itemMetaText}>
                                  Costo: <Text style={{ fontWeight: "bold" }}>${Number(item.unitCost || 0).toFixed(2)}</Text>
                                </Text>
                                {item.category ? (
                                  <Text style={styles.itemMetaText}>Cat: {item.category}</Text>
                                ) : null}
                              </View>

                              {/* Indicadores de uso real */}
                              <View style={styles.usageTagsRow}>
                                {relPurchases.pendingCount > 0 ? (
                                  <View style={styles.activeUsageBadge}>
                                    <Text style={styles.activeUsageBadgeText}>
                                      📦 {relPurchases.pendingCount} pedido(s) pendiente(s)
                                    </Text>
                                  </View>
                                ) : relPurchases.allCount > 0 ? (
                                  <View style={styles.historyUsageBadge}>
                                    <Text style={styles.historyUsageBadgeText}>
                                      📋 {relPurchases.allCount} pedidos en historial
                                    </Text>
                                  </View>
                                ) : (
                                  <View style={styles.zeroUsageBadge}>
                                    <Text style={styles.zeroUsageBadgeText}>⚪ 0 pedidos registrados</Text>
                                  </View>
                                )}

                                {relRecipes.length > 0 ? (
                                  <View style={styles.recipeUsageBadge}>
                                    <Text style={styles.recipeUsageBadgeText}>
                                      🍲 {relRecipes.length} receta(s) vinculada(s)
                                    </Text>
                                  </View>
                                ) : null}
                              </View>
                            </View>

                            <TouchableOpacity
                              style={styles.detailBtn}
                              onPress={() => setSelectedItemDetail(item)}
                            >
                              <Text style={styles.detailBtnText}>Ver Auditoría</Text>
                            </TouchableOpacity>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                );
              })
            )}
          </View>
        ) : (
          // Vista plana para Todos / Activos / Inactivos
          <View>
            {filteredData.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyStateTitle}>No se encontraron insumos</Text>
                <Text style={styles.emptyStateText}>Intente ajustar los términos de búsqueda o proveedor.</Text>
              </View>
            ) : (
              filteredData.map((item) => {
                const relPurchases = purchaseRelations[String(item.id)] || { pendingCount: 0, allCount: 0 };
                const relRecipes = recipeRelations[String(item.id)] || [];

                return (
                  <View key={item.id} style={styles.flatItemCard}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                        <Text style={styles.flatItemName}>{item.name}</Text>
                        <TouchableOpacity
                          style={styles.idBadge}
                          onPress={() => handleCopyId(item.id)}
                          title="Copiar ID"
                        >
                          <Text style={styles.idBadgeText}>{item.id}</Text>
                          <Copy size={11} color={copiedId === item.id ? "#10b981" : "#64748b"} style={{ marginLeft: 4 }} />
                        </TouchableOpacity>
                        {item.status === "inactive" && (
                          <View style={styles.inactiveTag}>
                            <Text style={styles.inactiveTagText}>Inactivo</Text>
                          </View>
                        )}
                      </View>

                      <Text style={styles.flatItemSub}>
                        Proveedor: <Text style={{ fontWeight: "600" }}>{item.supplier || "SIN PROVEEDOR"}</Text> • Stock:{" "}
                        <Text style={{ fontWeight: "600" }}>{item.currentStock || 0} {item.unit}</Text> • Costo:{" "}
                        <Text style={{ fontWeight: "600" }}>${Number(item.unitCost || 0).toFixed(2)}</Text>
                      </Text>

                      <View style={styles.usageTagsRow}>
                        {relPurchases.pendingCount > 0 && (
                          <View style={styles.activeUsageBadge}>
                            <Text style={styles.activeUsageBadgeText}>
                              📦 {relPurchases.pendingCount} pedido(s) pendiente(s)
                            </Text>
                          </View>
                        )}
                        {relRecipes.length > 0 && (
                          <View style={styles.recipeUsageBadge}>
                            <Text style={styles.recipeUsageBadgeText}>
                              🍲 {relRecipes.length} receta(s)
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>

                    <TouchableOpacity
                      style={styles.detailBtn}
                      onPress={() => setSelectedItemDetail(item)}
                    >
                      <Text style={styles.detailBtnText}>Ver Auditoría</Text>
                    </TouchableOpacity>
                  </View>
                );
              })
            )}
          </View>
        )}
      </ScrollView>

      {/* Modal de Detalle Completo de Auditoría */}
      <Modal visible={!!selectedItemDetail} transparent={true} animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>{selectedItemDetail?.name}</Text>
                <Text style={styles.modalSubtitle}>
                  Proveedor: {selectedItemDetail?.supplier || "SIN PROVEEDOR"}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setSelectedItemDetail(null)}
              >
                <Text style={{ fontSize: 18, color: "#64748b", fontWeight: "bold" }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              {/* Información Técnica */}
              <View style={styles.detailSection}>
                <Text style={styles.detailSectionTitle}>Identificación y Registro en Base de Datos</Text>
                <View style={styles.detailGrid}>
                  <View style={styles.detailGridCol}>
                    <Text style={styles.detailFieldLabel}>Document ID (Firestore):</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={styles.detailFieldValueMonospace}>{selectedItemDetail?.id}</Text>
                      <TouchableOpacity onPress={() => handleCopyId(selectedItemDetail?.id)}>
                        <Copy size={13} color="#0038A8" />
                      </TouchableOpacity>
                    </View>
                  </View>
                  <View style={styles.detailGridCol}>
                    <Text style={styles.detailFieldLabel}>Estado en Catálogo:</Text>
                    <Text style={styles.detailFieldValue}>
                      {selectedItemDetail?.status === "inactive" ? "Inactivo" : "Activo"}
                    </Text>
                  </View>
                  <View style={styles.detailGridCol}>
                    <Text style={styles.detailFieldLabel}>Stock Actual / Mínimo:</Text>
                    <Text style={styles.detailFieldValue}>
                      {selectedItemDetail?.currentStock || 0} {selectedItemDetail?.unit} (Mín: {selectedItemDetail?.minStock || 0})
                    </Text>
                  </View>
                  <View style={styles.detailGridCol}>
                    <Text style={styles.detailFieldLabel}>Costo Unitario:</Text>
                    <Text style={styles.detailFieldValue}>
                      ${Number(selectedItemDetail?.unitCost || 0).toFixed(2)} / {selectedItemDetail?.unit}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Pedidos Asociados */}
              <View style={styles.detailSection}>
                <Text style={styles.detailSectionTitle}>
                  Pedidos Asociados ({purchaseRelations[String(selectedItemDetail?.id)]?.orders.length || 0})
                </Text>
                {(!purchaseRelations[String(selectedItemDetail?.id)] ||
                  purchaseRelations[String(selectedItemDetail?.id)].orders.length === 0) ? (
                  <Text style={styles.detailEmptyText}>
                    Ningún pedido ha referenciado este ID de insumo. Es seguro considerarlo para desactivación futura si se confirma duplicidad.
                  </Text>
                ) : (
                  <View style={styles.orderListContainer}>
                    {purchaseRelations[String(selectedItemDetail?.id)].orders.map((po, index) => {
                      const isPending =
                        (po.status || "").toLowerCase().includes("pend") ||
                        (po.status || "").toLowerCase().includes("parc");
                      return (
                        <View key={`${po.orderId}_${index}`} style={styles.orderItemCard}>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                              <Text style={styles.orderIdText}>{po.orderId}</Text>
                              <View
                                style={[
                                  styles.orderStatusBadge,
                                  isPending ? styles.orderStatusPending : styles.orderStatusDone,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.orderStatusText,
                                    isPending ? styles.orderStatusTextPending : styles.orderStatusTextDone,
                                  ]}
                                >
                                  {po.status || "Pendiente"}
                                </Text>
                              </View>
                            </View>
                            <Text style={styles.orderDateText}>
                              Fecha: {po.date ? new Date(po.date).toLocaleDateString() : "Sin fecha"} • Cantidad: {po.orderedQty} {po.unit}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>

              {/* Fichas Técnicas / Recetas Asociadas */}
              <View style={styles.detailSection}>
                <Text style={styles.detailSectionTitle}>
                  Recetas / Fichas Técnicas ({recipeRelations[String(selectedItemDetail?.id)]?.length || 0})
                </Text>
                {(!recipeRelations[String(selectedItemDetail?.id)] ||
                  recipeRelations[String(selectedItemDetail?.id)].length === 0) ? (
                  <Text style={styles.detailEmptyText}>
                    Este insumo no forma parte de ninguna ficha técnica actualmente.
                  </Text>
                ) : (
                  <View style={styles.recipeListContainer}>
                    {recipeRelations[String(selectedItemDetail?.id)].map((rec, index) => (
                      <View key={`${rec.recipeId}_${index}`} style={styles.recipeItemBadge}>
                        <Utensils size={12} color="#0038A8" style={{ marginRight: 4 }} />
                        <Text style={styles.recipeItemText}>
                          {rec.name} ({rec.qty} {rec.unit})
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.modalCloseFooterBtn}
                onPress={() => setSelectedItemDetail(null)}
              >
                <Text style={styles.modalCloseFooterBtnText}>Cerrar Auditoría</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  restrictedContainer: {
    flex: 1,
    backgroundColor: "#f8fafc",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  restrictedCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 28,
    alignItems: "center",
    maxWidth: 420,
    borderWidth: 1,
    borderColor: "#fee2e2",
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
  },
  restrictedTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#b91c1c",
    marginBottom: 8,
  },
  restrictedText: {
    fontSize: 13,
    color: "#475569",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 20,
  },
  restrictedBackBtn: {
    backgroundColor: "#0038A8",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  restrictedBackBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 13,
  },
  header: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  headerTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  backBtnText: {
    fontSize: 12,
    fontWeight: "bold",
    color: "#0038A8",
  },
  securityBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#d1fae5",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#a7f3d0",
  },
  securityBadgeText: {
    fontSize: 11,
    color: "#065f46",
    fontWeight: "600",
  },
  title: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#0f172a",
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 12,
    color: "#64748b",
    marginBottom: 12,
  },
  auditBanner: {
    flexDirection: "row",
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    padding: 10,
    borderRadius: 8,
  },
  auditBannerText: {
    fontSize: 12,
    color: "#0369a1",
    lineHeight: 18,
    flex: 1,
  },
  tabsRow: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 8,
    flexWrap: "wrap",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  tabButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
  },
  tabButtonActive: {
    backgroundColor: "#0038A8",
  },
  tabText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#475569",
  },
  tabTextActive: {
    color: "#ffffff",
  },
  filtersBar: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
    flexWrap: "wrap",
    backgroundColor: "#f8fafc",
  },
  searchBox: {
    flex: 1,
    minWidth: 220,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 38,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: "#0f172a",
    outlineStyle: "none",
  },
  supplierFilterBox: {
    flexDirection: "row",
    alignItems: "center",
  },
  contentScroll: {
    flex: 1,
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 80,
  },
  statsSummaryCard: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "space-around",
    flexWrap: "wrap",
    gap: 10,
  },
  statSummaryCol: {
    alignItems: "center",
  },
  statSummaryNumber: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#0038A8",
  },
  statSummaryLabel: {
    fontSize: 11,
    color: "#64748b",
  },
  statSummaryDivider: {
    width: 1,
    height: 30,
    backgroundColor: "#e2e8f0",
  },
  duplicateGroupCard: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 16,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.03,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  duplicateGroupHeader: {
    backgroundColor: "#f8fafc",
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  duplicateGroupName: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#0f172a",
  },
  duplicateGroupSupplier: {
    fontSize: 12,
    color: "#64748b",
    marginTop: 4,
  },
  copiesBadge: {
    backgroundColor: "#fef3c7",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#fde68a",
  },
  copiesBadgeText: {
    fontSize: 11,
    color: "#92400e",
    fontWeight: "bold",
  },
  pendingAlertBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fee2e2",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#fecaca",
  },
  pendingAlertBadgeText: {
    fontSize: 11,
    color: "#991b1b",
    fontWeight: "bold",
  },
  duplicateItemsList: {
    padding: 10,
    gap: 8,
  },
  subItemRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 8,
    padding: 12,
    gap: 12,
  },
  subItemRowHighlighted: {
    borderColor: "#93c5fd",
    backgroundColor: "#eff6ff",
  },
  subItemIndex: {
    fontSize: 12,
    fontWeight: "bold",
    color: "#64748b",
  },
  idBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  idBadgeText: {
    fontSize: 11,
    fontFamily: "monospace",
    color: "#334155",
    fontWeight: "600",
  },
  warningTag: {
    backgroundColor: "#ffedd5",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  warningTagText: {
    fontSize: 10,
    color: "#c2410c",
    fontWeight: "600",
  },
  inactiveTag: {
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  inactiveTagText: {
    fontSize: 10,
    color: "#64748b",
    fontWeight: "bold",
  },
  itemMetaRow: {
    flexDirection: "row",
    gap: 12,
    flexWrap: "wrap",
    marginBottom: 6,
  },
  itemMetaText: {
    fontSize: 12,
    color: "#334155",
  },
  usageTagsRow: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
    alignItems: "center",
  },
  activeUsageBadge: {
    backgroundColor: "#dcfce7",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  activeUsageBadgeText: {
    fontSize: 11,
    color: "#15803d",
    fontWeight: "bold",
  },
  historyUsageBadge: {
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  historyUsageBadgeText: {
    fontSize: 11,
    color: "#0369a1",
    fontWeight: "600",
  },
  zeroUsageBadge: {
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  zeroUsageBadgeText: {
    fontSize: 11,
    color: "#64748b",
  },
  recipeUsageBadge: {
    backgroundColor: "#f3e8ff",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  recipeUsageBadgeText: {
    fontSize: 11,
    color: "#7e22ce",
    fontWeight: "600",
  },
  detailBtn: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  detailBtnText: {
    fontSize: 11,
    fontWeight: "bold",
    color: "#0038A8",
  },
  flatItemCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 12,
  },
  flatItemName: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#0f172a",
  },
  flatItemSub: {
    fontSize: 12,
    color: "#64748b",
    marginBottom: 6,
  },
  emptyState: {
    alignItems: "center",
    paddingVertical: 40,
  },
  emptyStateTitle: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#334155",
    marginBottom: 4,
  },
  emptyStateText: {
    fontSize: 12,
    color: "#64748b",
    textAlign: "center",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    width: "100%",
    maxWidth: 600,
    maxHeight: "85%",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 16,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 18,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#0f172a",
  },
  modalSubtitle: {
    fontSize: 12,
    color: "#64748b",
    marginTop: 2,
  },
  modalCloseBtn: {
    padding: 6,
  },
  modalBody: {
    padding: 18,
  },
  detailSection: {
    marginBottom: 20,
  },
  detailSectionTitle: {
    fontSize: 13,
    fontWeight: "bold",
    color: "#1e293b",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    paddingBottom: 4,
  },
  detailGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  detailGridCol: {
    flex: 1,
    minWidth: 200,
    backgroundColor: "#f8fafc",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  detailFieldLabel: {
    fontSize: 11,
    color: "#64748b",
    marginBottom: 2,
  },
  detailFieldValue: {
    fontSize: 13,
    fontWeight: "bold",
    color: "#0f172a",
  },
  detailFieldValueMonospace: {
    fontSize: 12,
    fontFamily: "monospace",
    fontWeight: "bold",
    color: "#0038A8",
  },
  detailEmptyText: {
    fontSize: 12,
    color: "#64748b",
    fontStyle: "italic",
    padding: 8,
    backgroundColor: "#f8fafc",
    borderRadius: 6,
  },
  orderListContainer: {
    gap: 8,
  },
  orderItemCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  orderIdText: {
    fontSize: 12,
    fontWeight: "bold",
    color: "#0f172a",
  },
  orderStatusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  orderStatusPending: {
    backgroundColor: "#fef3c7",
  },
  orderStatusDone: {
    backgroundColor: "#e2e8f0",
  },
  orderStatusText: {
    fontSize: 10,
    fontWeight: "bold",
  },
  orderStatusTextPending: {
    color: "#92400e",
  },
  orderStatusTextDone: {
    color: "#475569",
  },
  orderDateText: {
    fontSize: 11,
    color: "#64748b",
    marginTop: 2,
  },
  recipeListContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  recipeItemBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  recipeItemText: {
    fontSize: 11,
    color: "#1e293b",
    fontWeight: "500",
  },
  modalFooter: {
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    alignItems: "flex-end",
    backgroundColor: "#f8fafc",
  },
  modalCloseFooterBtn: {
    backgroundColor: "#0038A8",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  modalCloseFooterBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 12,
  },
});
