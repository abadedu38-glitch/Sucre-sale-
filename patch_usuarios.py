import re

with open('src/screens/UsuariosScreen.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# role badge logic
badge_old = """          isSuperAdmin
            ? { backgroundColor: "#e0f2fe", borderColor: "#0284c7" }
            : item.role === "admin"
            ? { backgroundColor: "#e0f2fe", borderColor: "#0284c7" }
            : { backgroundColor: "#f1f5f9", borderColor: "#cbd5e1" }"""
badge_new = """          isSuperAdmin
            ? { backgroundColor: "#e0f2fe", borderColor: "#0284c7" }
            : item.role === "admin"
            ? { backgroundColor: "#e0f2fe", borderColor: "#0284c7" }
            : item.role === "bodega"
            ? { backgroundColor: "#fdf4ff", borderColor: "#d946ef" }
            : { backgroundColor: "#f1f5f9", borderColor: "#cbd5e1" }"""
content = content.replace(badge_old, badge_new)

text_old = """            isSuperAdmin
              ? { color: "#0369a1" }
              : item.role === "admin"
              ? { color: "#0369a1" }
              : { color: "#475569" }"""
text_new = """            isSuperAdmin
              ? { color: "#0369a1" }
              : item.role === "admin"
              ? { color: "#0369a1" }
              : item.role === "bodega"
              ? { color: "#a21caf" }
              : { color: "#475569" }"""
content = content.replace(text_old, text_new)

label_old = '{isSuperAdmin ? "Administrador" : item.role === "admin" ? "Administrador" : "Personal"}'
label_new = '{isSuperAdmin ? "Administrador" : item.role === "admin" ? "Administrador" : item.role === "bodega" ? "Bodega" : "Personal"}'
content = content.replace(label_old, label_new)

# dropdown
dropdown_old = """                <TouchableOpacity
                  style={[
                    styles.roleOption,
                    selectedRole === "admin" && styles.roleOptionActive,
                  ]}
                  onPress={() => setSelectedRole("admin")}
                >
                  <Text
                    style={[
                      styles.roleOptionText,
                      selectedRole === "admin" && styles.roleOptionTextActive,
                    ]}
                  >
                    Administrador
                  </Text>
                </TouchableOpacity>"""

dropdown_new = dropdown_old + """
                <TouchableOpacity
                  style={[
                    styles.roleOption,
                    selectedRole === "bodega" && styles.roleOptionActive,
                  ]}
                  onPress={() => setSelectedRole("bodega")}
                >
                  <Text
                    style={[
                      styles.roleOptionText,
                      selectedRole === "bodega" && styles.roleOptionTextActive,
                    ]}
                  >
                    Bodega
                  </Text>
                </TouchableOpacity>"""

content = content.replace(dropdown_old, dropdown_new)

with open('src/screens/UsuariosScreen.jsx', 'w', encoding='utf-8') as f:
    f.write(content)
