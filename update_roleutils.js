const fs = require('fs');
let code = fs.readFileSync('src/utils/roleUtils.js', 'utf8');
code = code.replace(/if \(r === "super_admin" \|\| r === "admin"\) return "cocina";/g, '');
code = code.replace(/let effectiveRole = role === "unknown" \? "cocina" : \(role \|\| "cocina"\)\.toLowerCase\(\);/g, 'let effectiveRole = role === "unknown" ? "unknown" : (role || "unknown").toLowerCase();');
code = code.replace(/if \(effectiveRole === "super_admin"\) effectiveRole = "cocina";/g, '');
code = code.replace(/if \(effectiveRole === "admin"\) effectiveRole = "cocina";/g, '');
fs.writeFileSync('src/utils/roleUtils.js', code);
