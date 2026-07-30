import re

with open('src/screens/PurchasesScreen.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Hide deleteBtnIcon
delete_btn = """          <TouchableOpacity
            style={styles.deleteBtnIcon}
            onPress={() => handleDeleteOrder(item.id)}
          >
            <Text style={styles.deleteBtnIconText}>Eliminar</Text>
          </TouchableOpacity>"""
content = content.replace(delete_btn, "{role !== 'bodega' && (\n" + delete_btn + "\n          )}")

# 2. Hide receiveBtn
receive_btn = """      {(item.status === "Pendiente" || item.status === "Parcial" || item.status === "Recibido con Incidencia") && (
        <TouchableOpacity
          style={styles.receiveBtn}
          onPress={() => openReceiveModal(item)}
        >
          <Text style={styles.receiveBtnText}>Registrar Recepción</Text>
        </TouchableOpacity>
      )}"""
content = content.replace(receive_btn, """      {role !== 'bodega' && (item.status === "Pendiente" || item.status === "Parcial" || item.status === "Recibido con Incidencia") && (
        <TouchableOpacity
          style={styles.receiveBtn}
          onPress={() => openReceiveModal(item)}
        >
          <Text style={styles.receiveBtnText}>Registrar Recepción</Text>
        </TouchableOpacity>
      )}""")

# 3. Hide deleteAllBtn
delete_all_btn = """        <TouchableOpacity
          style={styles.deleteAllBtn}
          onPress={() => setDeleteAllModalVisible(true)}
        >
          <Text style={styles.deleteAllBtnText}>Vaciar Todo</Text>
        </TouchableOpacity>"""
content = content.replace(delete_all_btn, "{role !== 'bodega' && (\n" + delete_all_btn + "\n        )}")

# 4. Hide fab
fab = """      <TouchableOpacity
        style={styles.fab}
        onPress={() => setModalVisible(true)}
      >
        <Text style={styles.fabIcon}>+</Text>
      </TouchableOpacity>"""
content = content.replace(fab, "{role !== 'bodega' && (\n" + fab + "\n      )}")


with open('src/screens/PurchasesScreen.jsx', 'w', encoding='utf-8') as f:
    f.write(content)

