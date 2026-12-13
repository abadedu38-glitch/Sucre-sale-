import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { initializeApp, cert, App } from "firebase-admin/app";
import { getAuth, Auth } from "firebase-admin/auth";
import { getMessaging as getAdminMessaging } from "firebase-admin/messaging";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";

// Initialize Firebase Admin lazily
let adminApp: App | null = null;
function getAdminAuth(): Auth {
  if (!adminApp) {
    const serviceAccountStr = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!serviceAccountStr) {
      throw new Error("FIREBASE_SERVICE_ACCOUNT variable de entorno no configurada.");
    }
    const serviceAccount = JSON.parse(serviceAccountStr);
    adminApp = initializeApp({
      credential: cert(serviceAccount)
    });
  }
  return getAuth(adminApp);
}

function getAdminDb() {
  if (!adminApp) getAdminAuth(); // ensure init
  return getAdminFirestore(adminApp);
}

function getAdminMsg() {
  if (!adminApp) getAdminAuth();
  return getAdminMessaging(adminApp!);
}

async function sendPushToEmails(
  db: FirebaseFirestore.Firestore,
  targetEmails: Set<string>,
  payload: {
    title: string;
    body: string;
    data: Record<string, string>;
    url?: string;
  }
) {
  let tokens: string[] = [];
  const tokenToEmail: Record<string, string> = {};

  for (const email of targetEmails) {
    const userDoc = await db.collection("users").doc(email).get();
    if (userDoc.exists) {
      const fcmTokens = userDoc.data()?.fcmTokens || [];
      fcmTokens.forEach((t: string) => {
        if (t && typeof t === "string") {
          tokens.push(t);
          tokenToEmail[t] = email;
        }
      });
    }
  }

  // Deduplicar tokens antes de enviar
  const uniqueTokens = Array.from(new Set(tokens));
  if (uniqueTokens.length === 0) {
    return { success: true, count: 0 };
  }

  const msgClient = getAdminMsg();
  const targetUrl = payload.url || "/";

  const response = await msgClient.sendEachForMulticast({
    tokens: uniqueTokens,
    notification: {
      title: payload.title,
      body: payload.body,
    },
    data: payload.data,
    webpush: {
      headers: {
        Urgency: "high",
        TTL: "86400"
      },
      notification: {
        icon: "/icon-192.png",
        badge: "/icon.svg",
        requireInteraction: true
      },
      fcmOptions: {
        link: targetUrl
      }
    }
  });

  // Limpieza segura únicamente cuando Firebase confirme token no registrado o inválido
  if (response.failureCount > 0) {
    const invalidByEmail: Record<string, string[]> = {};
    response.responses.forEach((resp, idx) => {
      if (!resp.success) {
        const errCode = resp.error?.code;
        if (
          errCode === "messaging/invalid-registration-token" ||
          errCode === "messaging/registration-token-not-registered"
        ) {
          const badToken = uniqueTokens[idx];
          const email = tokenToEmail[badToken];
          if (email) {
            if (!invalidByEmail[email]) invalidByEmail[email] = [];
            invalidByEmail[email].push(badToken);
          }
        }
      }
    });

    const { FieldValue } = require("firebase-admin/firestore");
    for (const [email, tokensToRemove] of Object.entries(invalidByEmail)) {
      await db.collection("users").doc(email).update({
        fcmTokens: FieldValue.arrayRemove(...tokensToRemove)
      }).catch(e => console.warn("Failed to remove invalid tokens for", email, e));
    }
  }

  return { success: true, count: uniqueTokens.length, successCount: response.successCount };
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API routes FIRST
  app.delete("/api/users/:email", async (req, res) => {
    try {
      const email = req.params.email.toLowerCase();
      const authClient = getAdminAuth();
      const user = await authClient.getUserByEmail(email);
      await authClient.deleteUser(user.uid);
      res.json({ success: true, message: `Usuario ${email} eliminado de Auth.` });
    } catch (err: any) {
      console.error("Error eliminando usuario de Auth:", err);
      if (err.code === "auth/user-not-found") {
         res.json({ success: true, message: "Usuario no existe en Auth." });
      } else {
         res.status(500).json({ error: err.message });
      }
    }
  });

  app.post("/api/notifications/chat", async (req, res) => {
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

      const db = getAdminDb();
      const senderUserDoc = await db.collection("users").doc(senderEmail).get();
      if (!senderUserDoc.exists || senderUserDoc.data()?.status !== "Activo") {
        return res.status(403).json({ error: "Usuario inactivo o no autorizado" });
      }

      const { chatId, senderName, text } = req.body;
      const chatDoc = await db.collection("chats").doc(chatId).get();
      if (!chatDoc.exists) return res.json({ success: false });

      const participants = (chatDoc.data()?.participants || []).map((p: string) => p.toLowerCase());
      const senderRole = (senderUserDoc.data()?.role || "").toLowerCase();
      const isPrivileged = senderRole === "super_admin" || senderRole === "admin" || senderEmail === "abadedu38@gmail.com";

      if (!participants.includes(senderEmail) && !isPrivileged) {
        return res.status(403).json({ error: "No autorizado para este chat" });
      }

      const superAdmins = await db.collection("users").where("role", "==", "super_admin").get();
      const superAdminEmails = superAdmins.docs.map(d => d.id.toLowerCase());

      const targetEmails = new Set<string>([...participants, ...superAdminEmails]);
      targetEmails.delete(senderEmail);

      const result = await sendPushToEmails(db, targetEmails, {
        title: `💬 Mensaje de ${senderName}`,
        body: text.substring(0, 50) + (text.length > 50 ? "..." : ""),
        data: { type: "chat", chatId: String(chatId), url: "/" },
        url: "/"
      });

      res.json({ success: true, notified: result.count });
    } catch (err: any) {
      console.error("FCM chat error:", err);
      res.status(500).json({ error: err.message });
    }
  });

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

      const db = getAdminDb();
      const senderUserDoc = await db.collection("users").doc(senderEmail).get();
      if (!senderUserDoc.exists || senderUserDoc.data()?.status !== "Activo") {
        return res.status(403).json({ error: "Usuario inactivo o no autorizado" });
      }

      const { orderId, itemName, text, targetRole } = req.body;
      if (!["bodega", "cocina", "barra"].includes(targetRole)) {
        return res.status(400).json({ error: "targetRole no válido" });
      }

      const targetEmails = new Set<string>();
      
      // Listas cerradas operativas estrictas
      // COCINA: Eduardo, Andrea y Naty
      const cocinaEmails = ["abadedu38@gmail.com", "andrea.cocina@sucresale.com", "naty.cocina@sucresale.com"];
      // BARRA: David, Harold, Michael y Elvis (correo verificado en Auth terminado en .con)
      const barraEmails = ["david.salon@sucresale.com", "harold.salon@sucresale.com", "michael.salon@sucresale.com", "elvisvacu@gmail.con"];

      const usersSnap = await db.collection("users").get();
      usersSnap.forEach(doc => {
        const u = doc.data();
        if (u.status !== "Activo") return;
        const uRole = (u.role || "").toLowerCase();
        const email = doc.id.toLowerCase();
        
        if (targetRole === "bodega") {
          // BODEGA: Usuarios activos con rol bodega
          if (uRole === "bodega") {
            targetEmails.add(email);
          }
        } else if (targetRole === "cocina") {
          // COCINA: Únicamente la lista cerrada de Cocina
          if (cocinaEmails.includes(email)) {
            targetEmails.add(email);
          }
        } else if (targetRole === "barra") {
          // BARRA: Únicamente la lista cerrada de Barra
          // REGLA ESPECIAL ANDREA: Aunque Andrea tiene acceso operativo a Barra en UI, NUNCA recibe push de Barra
          if (email === "andrea.cocina@sucresale.com") return;
          // Eduardo conserva super_admin pero su área operativa es Cocina; NO recibe push de Barra
          if (email === "abadedu38@gmail.com") return;

          if (barraEmails.includes(email)) {
            targetEmails.add(email);
          }
        }
      });
      
      // Salvaguarda explícita: Andrea NUNCA recibe push de Barra
      if (targetRole === "barra") {
        targetEmails.delete("andrea.cocina@sucresale.com");
        targetEmails.delete("abadedu38@gmail.com");
      }
      
      // Excluir siempre al remitente
      targetEmails.delete(senderEmail);

      const result = await sendPushToEmails(db, targetEmails, {
        title: `⚠️ Novedad en ${itemName}`,
        body: text,
        data: {
          type: "issue",
          orderId: String(orderId),
          url: `/purchases/${orderId}`
        },
        url: `/purchases/${orderId}`
      });

      res.json({ success: true, notified: result.count });
    } catch (err: any) {
      console.error("Error in /api/notifications/issue:", err);
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/notifications/order", async (req, res) => {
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

      const db = getAdminDb();
      const senderUserDoc = await db.collection("users").doc(senderEmail).get();
      if (!senderUserDoc.exists || senderUserDoc.data()?.status !== "Activo") {
        return res.status(403).json({ error: "Usuario inactivo o no autorizado" });
      }

      const { orderId, senderName, text } = req.body;
      const orderDoc = await db.collection("purchases").doc(String(orderId)).get();
      if (!orderDoc.exists) return res.status(404).json({ error: "Pedido no encontrado" });

      const orderData = orderDoc.data();
      const orderArea = (orderData?.area || "").toLowerCase();
      const isBarraOrder = orderArea === "barra" || 
        (orderData?.items && Array.isArray(orderData.items) && orderData.items.some((i: any) => (i.area || "").toLowerCase() === "barra"));

      const superAdmins = await db.collection("users").where("role", "==", "super_admin").get();
      const bodegas = await db.collection("users").where("role", "==", "bodega").get();
      
      const targetEmails = new Set<string>([
        ...superAdmins.docs.map(d => d.id.toLowerCase()),
        ...bodegas.docs.map(d => d.id.toLowerCase()),
        ...(orderData?.createdBy ? [String(orderData.createdBy).toLowerCase()] : [])
      ]);

      // REGLA ESPECIAL ANDREA: NUNCA recibe push de Barra
      if (isBarraOrder) {
        targetEmails.delete("andrea.cocina@sucresale.com");
        // Eduardo no recibe automáticamente pedidos de Barra salvo que él mismo los haya creado
        if (orderData?.createdBy?.toLowerCase() !== "abadedu38@gmail.com") {
          targetEmails.delete("abadedu38@gmail.com");
        }
      }

      // Excluir siempre al remitente
      targetEmails.delete(senderEmail);

      const result = await sendPushToEmails(db, targetEmails, {
        title: `📦 Incidencia - ${senderName}`,
        body: text.substring(0, 50) + (text.length > 50 ? "..." : ""),
        data: {
          type: "order",
          orderId: String(orderId),
          url: `/purchases/${orderId}`
        },
        url: `/purchases/${orderId}`
      });

      res.json({ success: true, notified: result.count });
    } catch (err: any) {
      console.error("FCM order error:", err);
      res.status(500).json({ error: err.message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
