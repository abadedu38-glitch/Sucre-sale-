# Reglas de Despliegue y Verificación

1. **Flujo Obligatorio:** Cambiar → Compilar → Verificar → Probar.
2. **Verificación Continua:** Después de cada cambio en el código, compila y verifica la aplicación.
3. **Disponibilidad Inmediata:** Asegúrate de que cada modificación quede inmediatamente disponible para que el usuario la pruebe en la vista previa. Reinicia el servidor de desarrollo si es necesario para aplicar los cambios.
4. **Cero Falsos Positivos:** No entregues una solución como "implementada" si existen errores de compilación o si la versión en vivo no refleja el código modificado.
5. **Corrección Proactiva:** Si existe algún error de compilación o visualización, corrígelo antes de terminar el turno.
6. **Conservación de Funcionalidad:** Mantén absolutamente intactas las demás funciones de la aplicación que no estén relacionadas con el requerimiento actual.
7. **Modificaciones Estrictas:** No hagas cambios adicionales no solicitados solo con el fin de "mejorar" el despliegue. Modifica únicamente lo solicitado.
