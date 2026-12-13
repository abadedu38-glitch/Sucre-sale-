import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  SafeAreaView
} from "react-native";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import { ArrowLeft, Send, MessageCircle, Trash2 } from "lucide-react";

export default function ChatScreen() {
  const { user, usersList } = useAuth();
  const { chats, sendMessage, markAsRead, deleteMessage } = useChat();
  const [activeChatId, setActiveChatId] = useState(null);
  const [messageText, setMessageText] = useState("");
  const [activeTab, setActiveTab] = useState("mine"); // "mine" | "notifications"
  const [isSending, setIsSending] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const scrollViewRef = useRef(null);

  const isSuperAdmin = user?.email?.toLowerCase() === "abadedu38@gmail.com";
  const currentUserEmail = user?.email?.toLowerCase();

  const isParticipantOfChat = (chat) => {
    if (!chat || !chat.participants) return false;
    return chat.participants.some(
      p => (p || "").toLowerCase() === currentUserEmail
    );
  };

  const myChats = chats.filter(c => isParticipantOfChat(c));
  const notificationChats = chats.filter(c => !isParticipantOfChat(c));

  const myUnreadCount = myChats.reduce((acc, chat) => {
    return acc + (chat.messages || []).filter(
      m => (m.sender || "").toLowerCase() !== currentUserEmail && !m.read
    ).length;
  }, 0);

  const notificationsUnreadCount = notificationChats.reduce((acc, chat) => {
    return acc + (chat.messages || []).filter(
      m => (m.sender || "").toLowerCase() !== currentUserEmail && !m.read
    ).length;
  }, 0);

  const displayedChats = isSuperAdmin
    ? (activeTab === "mine" ? myChats : notificationChats)
    : chats;

  const activeChat = chats.find(c => (c.chatId || c.id) === activeChatId);

  useEffect(() => {
    if (activeChatId) {
      const currentChat = chats.find(c => (c.chatId || c.id) === activeChatId);
      // Para abadedu38@gmail.com, si está en pestaña Notificaciones (no participante), NUNCA marcar como leído
      if (isSuperAdmin && currentChat && !isParticipantOfChat(currentChat)) {
        return;
      }
      markAsRead(activeChatId);
    }
  }, [activeChatId, chats, isSuperAdmin, currentUserEmail]);

  const handleSend = async () => {
    const textToSend = messageText.trim();
    if (!textToSend || isSending) return;
    
    setIsSending(true);
    setMessageText(""); // Inmediato para feedback instantáneo y evitar doble toque
    
    try {
      if (activeChatId) {
        const participants = activeChat?.participants || activeChatId.split("_");
        await sendMessage(activeChatId, textToSend, participants);
        setTimeout(() => {
          scrollViewRef.current?.scrollToEnd({ animated: true });
        }, 100);
      }
    } catch (err) {
      console.error("Error al enviar mensaje:", err);
    } finally {
      setIsSending(false);
    }
  };

  const handleDeleteMessage = async (msgId) => {
    if (!msgId || deletingId) return;
    const confirmDelete = window.confirm ? window.confirm("¿Deseas eliminar este mensaje?") : true;
    if (!confirmDelete) return;

    setDeletingId(msgId);
    try {
      const targetId = activeChat?.chatId || activeChat?.id || activeChatId;
      await deleteMessage(targetId, msgId);
    } catch (e) {
      console.error("Error al eliminar mensaje:", e);
    } finally {
      setDeletingId(null);
    }
  };

  const startChatWithUser = (targetEmail) => {
    const emails = [currentUserEmail, targetEmail].sort();
    const newChatId = `${emails[0]}_${emails[1]}`;
    setActiveChatId(newChatId);
  };

  const chatableUsers = usersList.filter(u => u.email.toLowerCase() !== currentUserEmail && u.status === "Activo");

  const formatTime = (timestamp) => {
    if (!timestamp) return "";
    const d = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  if (activeChatId) {
    const isObserverMode = isSuperAdmin && activeChat && !isParticipantOfChat(activeChat);

    return (
      <KeyboardAvoidingView 
        style={styles.container} 
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => setActiveChatId(null)} style={styles.backBtn}>
            <ArrowLeft size={24} color="#0f172a" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {activeChat 
                ? (isParticipantOfChat(activeChat)
                    ? (activeChat.participants || []).filter(p => (p || "").toLowerCase() !== currentUserEmail).join(", ") || "Chat"
                    : (activeChat.participants || []).join(", "))
                : "Nuevo Chat"}
            </Text>
            {isObserverMode && (
              <Text style={styles.headerSubtitle}>
                👁️ Notificación · Modo Observador (Sin confirmación de lectura)
              </Text>
            )}
          </View>
        </View>
        
        <ScrollView 
          style={styles.messagesContainer}
          ref={scrollViewRef}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
        >
          {(activeChat?.messages || []).map((msg, index) => {
            const isMe = (msg.sender || "").toLowerCase() === currentUserEmail;
            const canDelete = isMe || isSuperAdmin;
            const isDeletingThis = deletingId === msg.id;

            return (
              <View key={msg.id || index} style={[styles.messageBubble, isMe ? styles.messageMe : styles.messageThem]}>
                {!isMe && <Text style={styles.senderName}>{msg.senderName || msg.sender}</Text>}
                <Text style={[styles.messageText, !isMe && { color: "#0f172a" }]}>{msg.text}</Text>
                
                <View style={[styles.messageFooter, isMe ? { justifyContent: "flex-end" } : { justifyContent: "space-between" }]}>
                  <Text style={[styles.messageTime, !isMe && { color: "#64748b" }]}>{formatTime(msg.timestamp)}</Text>
                  {canDelete && (
                    <TouchableOpacity
                      onPress={() => handleDeleteMessage(msg.id)}
                      disabled={isDeletingThis}
                      style={[styles.deleteBtn, { opacity: isDeletingThis ? 0.3 : 0.75 }]}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      title="Eliminar mensaje"
                    >
                      <Trash2 size={12} color={isMe ? "#e0e7ff" : "#94a3b8"} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })}
        </ScrollView>
        
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            value={messageText}
            onChangeText={setMessageText}
            placeholder={isObserverMode ? "Intervenir en la conversación..." : "Escribe un mensaje..."}
            placeholderTextColor="#94a3b8"
            multiline
          />
          <TouchableOpacity 
            style={[styles.sendBtn, (!messageText.trim() || isSending) && { opacity: 0.5 }]} 
            onPress={handleSend}
            disabled={!messageText.trim() || isSending}
          >
            <Send size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    );
  }

  // Chat List View
  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>Mensajes</Text>
      
      {/* Pestañas exclusivas para abadedu38@gmail.com */}
      {isSuperAdmin && (
        <View style={styles.tabContainer}>
          <TouchableOpacity 
            style={[styles.tabBtn, activeTab === "mine" && styles.tabBtnActive]}
            onPress={() => setActiveTab("mine")}
          >
            <Text style={[styles.tabBtnText, activeTab === "mine" && styles.tabBtnTextActive]}>
              Mis Mensajes
            </Text>
            {myUnreadCount > 0 && (
              <View style={styles.tabBadge}>
                <Text style={styles.tabBadgeText}>{myUnreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.tabBtn, activeTab === "notifications" && styles.tabBtnActive]}
            onPress={() => setActiveTab("notifications")}
          >
            <Text style={[styles.tabBtnText, activeTab === "notifications" && styles.tabBtnTextActive]}>
              Notificaciones
            </Text>
            {notificationsUnreadCount > 0 && (
              <View style={styles.tabBadge}>
                <Text style={styles.tabBadgeText}>{notificationsUnreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      )}

      <Text style={styles.sectionTitle}>
        {isSuperAdmin 
          ? (activeTab === "mine" ? "Mis Chats Activos" : "Notificaciones de Terceros")
          : "Chats Activos"}
      </Text>

      {displayedChats.length === 0 ? (
        <Text style={styles.emptyText}>
          {isSuperAdmin && activeTab === "notifications"
            ? "No hay notificaciones de chats entre otros usuarios."
            : "No tienes mensajes aún."}
        </Text>
      ) : (
        <FlatList
          data={displayedChats}
          keyExtractor={(item) => item.chatId || item.id}
          renderItem={({ item }) => {
            let unread = 0;
            item.messages?.forEach(m => {
              if ((m.sender || "").toLowerCase() !== currentUserEmail && !m.read) unread++;
            });

            const isParticipant = isParticipantOfChat(item);
            const title = isParticipant
              ? (item.participants || []).filter(p => (p || "").toLowerCase() !== currentUserEmail).join(", ") || "Chat"
              : (item.participants || []).join(", ");

            return (
              <TouchableOpacity 
                style={styles.chatCard} 
                onPress={() => setActiveChatId(item.chatId || item.id)}
              >
                <View style={styles.chatInfo}>
                  <Text style={styles.chatTitle} numberOfLines={1}>
                    {title}
                  </Text>
                  <Text style={styles.lastMessage} numberOfLines={1}>
                    {item.lastMessage || "Sin mensajes"}
                  </Text>
                </View>
                <View style={styles.chatMeta}>
                  <Text style={styles.chatTime}>{formatTime(item.lastMessageTime)}</Text>
                  {unread > 0 && (
                    <View style={styles.unreadBadge}>
                      <Text style={styles.unreadText}>{unread}</Text>
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {(!isSuperAdmin || activeTab === "mine") && (
        <>
          <Text style={styles.sectionTitle}>Iniciar nuevo chat</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.usersList}>
            {chatableUsers.map(u => (
              <TouchableOpacity key={u.email} style={styles.userPill} onPress={() => startChatWithUser(u.email.toLowerCase())}>
                <MessageCircle size={16} color="#0f172a" style={{ marginRight: 6 }} />
                <Text style={styles.userPillText}>{u.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
    padding: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#0f172a",
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#475569",
    marginBottom: 12,
    marginTop: 8,
  },
  emptyText: {
    color: "#64748b",
    fontStyle: "italic",
    marginBottom: 24,
  },
  chatCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  chatInfo: {
    flex: 1,
  },
  chatTitle: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 4,
  },
  lastMessage: {
    fontSize: 14,
    color: "#64748b",
  },
  chatMeta: {
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  chatTime: {
    fontSize: 12,
    color: "#94a3b8",
  },
  unreadBadge: {
    backgroundColor: "#ef4444",
    borderRadius: 12,
    minWidth: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  unreadText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "bold",
  },
  usersList: {
    flexGrow: 0,
    marginBottom: 20,
  },
  userPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#e2e8f0",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 10,
  },
  userPillText: {
    color: "#0f172a",
    fontWeight: "500",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    marginBottom: 16,
  },
  backBtn: {
    padding: 8,
    marginRight: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#0f172a",
  },
  headerSubtitle: {
    fontSize: 11,
    color: "#64748b",
    marginTop: 2,
    fontWeight: "500",
  },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: "#e2e8f0",
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  tabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: 8,
  },
  tabBtnActive: {
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 3,
    elevation: 2,
  },
  tabBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#64748b",
  },
  tabBtnTextActive: {
    color: "#0038A8",
    fontWeight: "bold",
  },
  tabBadge: {
    backgroundColor: "#ef4444",
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    marginLeft: 6,
  },
  tabBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "bold",
  },
  messagesContainer: {
    flex: 1,
  },
  messageBubble: {
    maxWidth: "80%",
    padding: 12,
    borderRadius: 16,
    marginBottom: 12,
  },
  messageMe: {
    backgroundColor: "#0038A8",
    alignSelf: "flex-end",
    borderBottomRightRadius: 4,
  },
  messageThem: {
    backgroundColor: "#e2e8f0",
    alignSelf: "flex-start",
    borderBottomLeftRadius: 4,
  },
  messageText: {
    fontSize: 15,
    color: "#fff",
  },
  senderName: {
    fontSize: 12,
    color: "#475569",
    fontWeight: "bold",
    marginBottom: 4,
  },
  messageTime: {
    fontSize: 10,
    color: "rgba(255,255,255,0.7)",
  },
  messageFooter: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 6,
  },
  deleteBtn: {
    marginLeft: 10,
    padding: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
  },
  input: {
    flex: 1,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginRight: 10,
    fontSize: 15,
    maxHeight: 100,
  },
  sendBtn: {
    backgroundColor: "#0038A8",
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
