import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import { auth, db } from "../lib/firebase.js";
import { 
  collection, 
  doc, 
  setDoc, 
  onSnapshot, 
  query, 
  where, 
  orderBy, 
  updateDoc, 
  Timestamp, 
  arrayUnion 
} from "firebase/firestore";
import { useAuth } from "./AuthContext";

import { showNotification, vibrateDevice, updateAppBadge } from "../utils/notifications.js";

export const ChatContext = createContext(null);

export function ChatProvider({ children }) {
  const { user, usersList } = useAuth();
  const [chats, setChats] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const lastSendGuard = useRef({ key: "", time: 0 });

  useEffect(() => {
    if (!user) {
      setChats([]);
      setUnreadCount(0);
      return;
    }

    const email = (user.email || "").toLowerCase();
    const isSuperAdmin = email === "abadedu38@gmail.com";
    
    const chatsRef = collection(db, "chats");
    let q;
    
    if (isSuperAdmin) {
      q = query(chatsRef, orderBy("lastMessageTime", "desc"));
    } else {
      q = query(
        chatsRef, 
        where("participants", "array-contains", email),
        orderBy("lastMessageTime", "desc")
      );
    }

        let isFirstChatsLoad = true;
    let prevChatsMap = new Map();

    const unsubscribe = onSnapshot(q, { includeMetadataChanges: true }, (snapshot) => {
      const fetchedChats = snapshot.docs.map(d => ({
        ...d.data(),
        id: d.id
      }));

      if (!isFirstChatsLoad && !snapshot.metadata.hasPendingWrites) {
        snapshot.docChanges().forEach(change => {
          const data = change.doc.data();
          const id = change.doc.id;
          
          if (change.type === 'added') {
             const newMsgs = data.messages || [];
             if (newMsgs.length > 0) {
                const lastMsg = newMsgs[newMsgs.length - 1];
                if (lastMsg.sender !== email) {
                  showNotification('💬 Nuevo Mensaje', {
                    body: `${lastMsg.senderName || lastMsg.sender}: ${lastMsg.text ? lastMsg.text.substring(0,50) : ''}...`,
                    tag: 'chat-' + id
                  });
                  vibrateDevice([100, 50, 100]);
                }
             }
          } else if (change.type === 'modified') {
             const oldData = prevChatsMap.get(id);
             if (oldData) {
               const oldMsgs = oldData.messages || [];
               const newMsgs = data.messages || [];
               if (newMsgs.length > oldMsgs.length) {
                 const lastMsg = newMsgs[newMsgs.length - 1];
                 if (lastMsg.sender !== email) {
                    showNotification('💬 Nuevo Mensaje', {
                      body: `${lastMsg.senderName || lastMsg.sender}: ${lastMsg.text ? lastMsg.text.substring(0,50) : ''}...`,
                      tag: 'chat-' + id
                    });
                    vibrateDevice([100, 50, 100]);
                 }
               }
             }
          }
        });
      }

      prevChatsMap.clear();
      fetchedChats.forEach(c => prevChatsMap.set(c.id, c));
      isFirstChatsLoad = false;

      setChats(fetchedChats);
      let unread = 0;
      fetchedChats.forEach(chat => {
        const isParticipant = (chat.participants || []).some(
          p => (p || "").toLowerCase() === email
        );
        // For super admin, unreadCount only tracks messages in their own chats
        if (isSuperAdmin && !isParticipant) {
          return;
        }

        if (chat.messages) {
          chat.messages.forEach(msg => {
            if ((msg.sender || "").toLowerCase() !== email && !msg.read) {
              unread++;
            }
          });
        }
      });
      
      setUnreadCount(unread);
    }, (error) => {
      console.warn("Firestore snapshot error [chats]:", error.message);
    });
    return () => unsubscribe();
  }, [user]);


  const sendMessage = async (chatId, text, participants = []) => {
    const trimmedText = (text || "").trim();
    if (!user || !trimmedText) return;
    const email = (user.email || "").toLowerCase();

    // Anti-duplicate protection: prevent duplicate sending within 2.5 seconds
    const guardKey = `${chatId}_${email}_${trimmedText}`;
    const now = Date.now();
    if (lastSendGuard.current.key === guardKey && (now - lastSendGuard.current.time) < 2500) {
      console.warn("Mensaje duplicado bloqueado preventivamente:", guardKey);
      return;
    }
    lastSendGuard.current = { key: guardKey, time: now };

    const currentUserData = (usersList || []).find(u => (u.email || "").toLowerCase() === email);
    const senderName = currentUserData ? currentUserData.name : email;

    const chatRef = doc(db, "chats", chatId);
    
    const newMessage = {
      id: `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      sender: email,
      senderName,
      text: trimmedText,
      timestamp: Timestamp.now(),
      read: false
    };

    try {
      await setDoc(chatRef, {
        chatId,
        participants: participants && participants.length > 0 ? participants : [email],
        lastMessage: trimmedText,
        lastMessageTime: Timestamp.now(),
        messages: arrayUnion(newMessage)
      }, { merge: true });

      // Request Push Notification
      try {
        const token = user ? await user.getIdToken() : "";
        fetch("/api/notifications/chat", {
          method: "POST",
          headers: { 
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}` 
          },
          body: JSON.stringify({ 
            chatId, 
            senderName, 
            text: trimmedText 
          })
        }).catch(err => console.warn("Failed to request push notification:", err));
      } catch (tokenErr) {
        console.warn("Failed to get auth token for push:", tokenErr);
      }

    } catch (e) {
      console.error("Error sending chat message:", e);
    }
  };

  const deleteMessage = async (chatId, messageId) => {
    if (!user) return false;
    const email = (user.email || "").toLowerCase();
    const isSuperAdmin = email === "abadedu38@gmail.com";

    const targetChat = chats.find(c => c.id === chatId || c.chatId === chatId);
    if (!targetChat || !targetChat.messages) return false;

    const messageToDelete = targetChat.messages.find(m => m.id === messageId);
    if (!messageToDelete) return false;

    // Sender or SuperAdmin can delete
    if (!isSuperAdmin && (messageToDelete.sender || "").toLowerCase() !== email) {
      console.warn("No permission to delete message");
      return false;
    }

    const updatedMessages = targetChat.messages.filter(m => m.id !== messageId);
    const lastMsg = updatedMessages.length > 0 ? updatedMessages[updatedMessages.length - 1].text : "";
    const lastMsgTime = updatedMessages.length > 0 ? updatedMessages[updatedMessages.length - 1].timestamp : Timestamp.now();

    try {
      const chatRef = doc(db, "chats", targetChat.chatId || targetChat.id || chatId);
      await updateDoc(chatRef, {
        messages: updatedMessages,
        lastMessage: lastMsg,
        lastMessageTime: lastMsgTime
      });
      return true;
    } catch (e) {
      console.error("Error deleting message:", e);
      return false;
    }
  };

  const markAsRead = async (chatId) => {
    if (!user) return;
    const email = (user.email || "").toLowerCase();
    
    const targetChat = chats.find(c => c.id === chatId || c.chatId === chatId);
    if (!targetChat || !targetChat.messages) return;
    
    // Super Admin does not mark messages as read if not an explicit participant (Modo Notificaciones)
    const isParticipant = (targetChat.participants || []).some(
      p => (p || "").toLowerCase() === email
    );
    if (email === "abadedu38@gmail.com" && !isParticipant) {
      return;
    }

    let changed = false;
    const updatedMessages = targetChat.messages.map(msg => {
      if ((msg.sender || "").toLowerCase() !== email && !msg.read) {
        changed = true;
        return { ...msg, read: true };
      }
      return msg;
    });

    if (changed) {
      try {
        const chatRef = doc(db, "chats", targetChat.chatId || targetChat.id || chatId);
        await updateDoc(chatRef, { messages: updatedMessages });
      } catch (e) {
        console.error("Error marking messages as read:", e);
      }
    }
  };

  return (
    <ChatContext.Provider value={{ chats, unreadCount, sendMessage, markAsRead, deleteMessage }}>
      {children}
    </ChatContext.Provider>
  );
}

export const useChat = () => useContext(ChatContext);
