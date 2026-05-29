import { dbGet, dbAll, dbRun } from '../db.js';

// Get all conversations for a user
export const getConversations = async (req, res) => {
  try {
    const userId = req.user.id;
    
    // Get all unique conversations (both sent and received)
    const conversations = await dbAll(`
      SELECT DISTINCT
        CASE 
          WHEN sender_id = ? THEN receiver_id 
          ELSE sender_id 
        END as other_user_id,
        p.full_name as other_user_name,
        p.avatar_url as other_user_avatar,
        u.role as other_user_role,
        MAX(m.created_at) as last_message_time,
        (SELECT COUNT(*) FROM messages WHERE receiver_id = ? AND sender_id = other_user_id AND is_read = 0) as unread_count
      FROM messages m
      JOIN users u ON (CASE WHEN m.sender_id = ? THEN m.receiver_id ELSE m.sender_id END) = u.id
      JOIN profiles p ON u.id = p.user_id
      WHERE m.sender_id = ? OR m.receiver_id = ?
      GROUP BY other_user_id, other_user_name, other_user_avatar, other_user_role
      ORDER BY last_message_time DESC
    `, [userId, userId, userId, userId, userId]);

    res.json(conversations);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching conversations', error: error.message });
  }
};

// Get messages between two users
export const getMessages = async (req, res) => {
  try {
    const userId = req.user.id;
    const { otherUserId } = req.params;

    const messages = await dbAll(`
      SELECT 
        m.*,
        CASE WHEN m.sender_id = ? THEN 'sent' ELSE 'received' END as direction,
        p.full_name as sender_name,
        p.avatar_url as sender_avatar
      FROM messages m
      JOIN profiles p ON m.sender_id = p.user_id
      WHERE (m.sender_id = ? AND m.receiver_id = ?)
         OR (m.sender_id = ? AND m.receiver_id = ?)
      ORDER BY m.created_at ASC
    `, [userId, userId, otherUserId, otherUserId, userId]);

    // Mark received messages as read
    await dbRun(`
      UPDATE messages 
      SET is_read = 1 
      WHERE receiver_id = ? AND sender_id = ? AND is_read = 0
    `, [userId, otherUserId]);

    res.json(messages);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching messages', error: error.message });
  }
};

// Send a message
export const sendMessage = async (req, res) => {
  try {
    const senderId = req.user.id;
    const { receiver_id, content, item_type, item_id, item_title, item_description } = req.body;

    if (!receiver_id || !content) {
      return res.status(400).json({ message: 'Receiver ID and content are required' });
    }

    const result = await dbRun(`
      INSERT INTO messages (sender_id, receiver_id, content, item_type, item_id, item_title, item_description)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [senderId, receiver_id, content, item_type || null, item_id || null, item_title || null, item_description || null]);

    // Create notification for receiver
    await dbRun(`
      INSERT INTO notifications (user_id, title, message)
      VALUES (?, 'New Message', ?)
    `, [receiver_id, `You have a new message from ${req.user.profile?.full_name || 'Someone'}`]);

    res.status(201).json({ 
      message: 'Message sent successfully', 
      id: result.lastID 
    });
  } catch (error) {
    res.status(500).json({ message: 'Error sending message', error: error.message });
  }
};

// Mark messages as read
export const markAsRead = async (req, res) => {
  try {
    const userId = req.user.id;
    const { otherUserId } = req.params;

    await dbRun(`
      UPDATE messages 
      SET is_read = 1 
      WHERE receiver_id = ? AND sender_id = ? AND is_read = 0
    `, [userId, otherUserId]);

    res.json({ message: 'Messages marked as read' });
  } catch (error) {
    res.status(500).json({ message: 'Error marking messages as read', error: error.message });
  }
};

// Delete a message
export const deleteMessage = async (req, res) => {
  try {
    const userId = req.user.id;
    const { messageId } = req.params;

    // Check if user is sender or receiver
    const message = await dbGet(`
      SELECT * FROM messages WHERE id = ?
    `, [messageId]);

    if (!message) {
      return res.status(404).json({ message: 'Message not found' });
    }

    if (message.sender_id !== userId && message.receiver_id !== userId) {
      return res.status(403).json({ message: 'Not authorized to delete this message' });
    }

    await dbRun(`DELETE FROM messages WHERE id = ?`, [messageId]);

    res.json({ message: 'Message deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting message', error: error.message });
  }
};
