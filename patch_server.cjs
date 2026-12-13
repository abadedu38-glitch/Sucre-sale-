const fs = require('fs');
let content = fs.readFileSync('server.ts', 'utf8');

const newEndpoint = `
  app.post("/api/notifications/issue", async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Missing or invalid authorization header" });
      }
      const idToken = authHeader.split("Bearer ")[1];
      const authClient = getAdminAuth();
      const decodedToken = await authClient.verifyIdToken(idToken);
      const senderEmail = (decodedToken.email || "").toLowerCase();
      if (!senderEmail) {
        return res.status(401).json({ error: "No email in token" });
      }

      const { orderId, itemName, text, targetRole } = req.body;
      const db = getAdminDb();
      
      const targetEmails = new Set<string>();
      
      // Always notify super_admin and target role (Bodega, Cocina, Barra)
      const usersSnap = await db.collection("users").get();
      usersSnap.forEach(doc => {
        const u = doc.data();
        if (u.status !== "Activo") return;
        const uRole = (u.role || "").toLowerCase();
        const uAreas = (u.areas || []).map((a: string) => a.toLowerCase());
        
        if (uRole === "super_admin") {
          targetEmails.add(doc.id);
        } else if (targetRole === "bodega" && uRole === "bodega") {
          targetEmails.add(doc.id);
        } else if (targetRole === "cocina" && (uRole === "cocina" || uAreas.includes("cocina"))) {
          targetEmails.add(doc.id);
        } else if (targetRole === "barra" && (uRole === "barra" || uAreas.includes("barra"))) {
          targetEmails.add(doc.id);
        }
      });
      
      targetEmails.delete(senderEmail);

      let tokens: string[] = [];
      let tokenToEmail: Record<string, string> = {};
      for (const email of targetEmails) {
        const userDoc = await db.collection("users").doc(email).get();
        if (userDoc.exists) {
          const fcmTokens = userDoc.data()?.fcmTokens || [];
          fcmTokens.forEach((t: string) => {
            tokens.push(t);
            tokenToEmail[t] = email;
          });
        }
      }

      if (tokens.length > 0) {
        const msgClient = getAdminMessaging();
        const response = await msgClient.sendEachForMulticast({
          tokens,
          notification: {
            title: \`⚠️ Novedad en \${itemName}\`,
            body: text,
          },
          data: {
            type: "issue",
            orderId: String(orderId),
            url: \`/purchases/\${orderId}\`
          }
        });
        
        // Clean up invalid tokens
        const tokensToRemove = new Map<string, string[]>();
        response.responses.forEach((resp, idx) => {
          if (!resp.success) {
            const errCode = resp.error?.code;
            if (errCode === 'messaging/invalid-registration-token' || errCode === 'messaging/registration-token-not-registered') {
              const badToken = tokens[idx];
              const email = tokenToEmail[badToken];
              if (!tokensToRemove.has(email)) tokensToRemove.set(email, []);
              tokensToRemove.get(email)!.push(badToken);
            }
          }
        });

        for (const [email, badTokens] of tokensToRemove.entries()) {
          const ref = db.collection("users").doc(email);
          await ref.update({
            fcmTokens: getAdminDbModule().FieldValue.arrayRemove(...badTokens)
          }).catch(() => {});
        }
      }

      res.json({ success: true, notified: tokens.length });
    } catch (err: any) {
      console.error("Error in /api/notifications/issue:", err);
      res.status(500).json({ error: err.message });
    }
  });
`;

if (!content.includes('/api/notifications/issue')) {
  content = content.replace('app.post("/api/notifications/order"', newEndpoint + '\n  app.post("/api/notifications/order"');
  fs.writeFileSync('server.ts', content);
  console.log('Patched server.ts');
} else {
  console.log('Already patched');
}
