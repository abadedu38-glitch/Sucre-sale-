const fs = require('fs');
let code = fs.readFileSync('src/screens/DashboardScreen.jsx', 'utf8');

const modalJSX = `
      {/* MODAL: JUSTIFICAR */}
      <Modal visible={justificarModal.visible} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Justificar Incidencia</Text>
            
            <Text style={{ fontSize: 13, color: '#475569', marginBottom: 16 }}>
              Autoriza este rezagado/falta seleccionando un motivo válido. Esto actualizará el % de Cumplimiento Justificado.
            </Text>

            <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#1e293b', marginBottom: 8 }}>Motivo:</Text>
            <View style={{ marginBottom: 16 }}>
               {["Sobre pedido (pidió de más)", "Pedido corto (falta stock)", "Evento que modificó flujo"].map(m => (
                 <TouchableOpacity 
                   key={m} 
                   style={{
                     padding: 12, 
                     borderWidth: 1, 
                     borderColor: justificarModal.motivo === m ? '#0038A8' : '#e2e8f0', 
                     backgroundColor: justificarModal.motivo === m ? '#eff6ff' : '#fff',
                     borderRadius: 8,
                     marginBottom: 8
                   }}
                   onPress={() => setJustificarModal(prev => ({...prev, motivo: m}))}
                 >
                   <Text style={{ color: justificarModal.motivo === m ? '#0038A8' : '#475569', fontWeight: justificarModal.motivo === m ? 'bold' : 'normal' }}>
                     {m}
                   </Text>
                 </TouchableOpacity>
               ))}
            </View>

            <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#1e293b', marginBottom: 8 }}>Notas adicionales (Opcional):</Text>
            <TextInput
               style={{ backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, padding: 12, fontSize: 14, color: '#0f172a', minHeight: 80, textAlignVertical: 'top' }}
               placeholder="Ej: Feriado local, falta de proveedores, etc."
               multiline
               value={justificarModal.notas}
               onChangeText={t => setJustificarModal(prev => ({...prev, notas: t}))}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setJustificarModal({ visible: false, itemInfo: null, motivo: "", notas: "" })}>
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleSaveJustificacion}>
                <Text style={styles.saveBtnText}>Autorizar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <AppModal`;

code = code.replace('<AppModal', modalJSX);

fs.writeFileSync('src/screens/DashboardScreen.jsx', code);
console.log("Patched modal jsx!");
