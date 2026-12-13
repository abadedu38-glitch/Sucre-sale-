const fs = require('fs');
let code = fs.readFileSync('src/screens/DashboardScreen.jsx', 'utf8');

const newStylesBlock = `const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc", padding: 20 },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 16,
  },
  quickAccessContainer: { gap: 12 },
  quickBtn: {
    backgroundColor: "#fff",
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
  },
  quickBtnText: { color: "#0038A8", fontWeight: "bold", fontSize: 15 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: "80%",
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#1e293b",
    textAlign: "center",
    marginBottom: 20,
  },
  lowStockRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  lowStockInfo: { flex: 1 },
  lowStockName: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 4,
  },
  lowStockDetails: { fontSize: 13, color: "#64748b" },
  addBtn: {
    backgroundColor: "#0038A8",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  addBtnText: { color: "#fff", fontWeight: "bold", fontSize: 12 },
  emptyText: {
    textAlign: "center",
    color: "#64748b",
    marginVertical: 40,
    fontSize: 15,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 20,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
  },
  cancelBtnText: { color: "#475569", fontWeight: "bold", fontSize: 15 },
  saveBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#0038A8",
    alignItems: "center",
  },
  saveBtnText: { color: "#ffffff", fontWeight: "bold", fontSize: 15 },
  timeRangeTabs: {
    flexDirection: 'row',
    backgroundColor: '#f1f5f9',
    borderRadius: 8,
    padding: 4,
  },
  timeTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  timeTabActive: {
    backgroundColor: '#fff',
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
    elevation: 1,
  },
  timeTabText: {
    fontSize: 12,
    color: '#64748b',
    fontWeight: '600'
  },
  timeTabTextActive: {
    color: '#0038A8',
  },
  noDataText: {
    textAlign: 'center',
    color: '#9ca3af',
    fontSize: 12,
    marginTop: 12,
  },
  fulfillmentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    flexWrap: 'wrap',
    gap: 10
  },
  executiveBlock: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: "#000",
    shadowOpacity: 0.02,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 1,
  },
  execRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  execStat: {
    flex: 1,
    alignItems: 'center'
  },
  execDivider: {
    width: 1,
    height: '60%',
    backgroundColor: '#e2e8f0'
  },
  execStatTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#64748b',
    marginBottom: 8
  },
  execStatValue: {
    fontSize: 24,
    fontWeight: '900',
    color: '#0f172a',
    marginBottom: 4
  },
  execStatSub: {
    fontSize: 11,
    color: '#94a3b8',
    textAlign: 'center'
  },
  barsContainer: {
    marginTop: 16,
    gap: 12
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  barLabel: {
    width: 75,
    fontSize: 11,
    fontWeight: 'bold',
    color: '#334155'
  },
  barTrack: {
    flex: 1,
    height: 12,
    backgroundColor: '#f1f5f9',
    borderRadius: 6,
    overflow: 'hidden'
  },
  barFill: {
    height: '100%',
    borderRadius: 6
  },
  barValue: {
    width: 40,
    fontSize: 13,
    fontWeight: 'bold',
    color: '#1e293b',
    textAlign: 'right'
  },
  kpiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9'
  },
  kpiLabel: {
    fontSize: 14,
    color: '#475569'
  },
  kpiValue: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#0f172a'
  },
  inciRow: {
    backgroundColor: '#fff',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#e2e8f0'
  },
  inciRowFirst: {
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  inciTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#334155'
  },
  inciProduct: {
    fontSize: 14,
    color: '#0f172a',
    marginLeft: 22,
    marginBottom: 4,
    fontWeight: '500'
  },
  inciFooter: {
    fontSize: 12,
    color: '#64748b',
    marginLeft: 22
  },
});`;

code = code.replace(/const styles = StyleSheet\.create\(\{[\s\S]*\}\);/, newStylesBlock);

fs.writeFileSync('src/screens/DashboardScreen.jsx', code);
console.log("Styles fully replaced.");
