const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema({
  chatId: {
    type: Number,
    required: true
  },
  topicId: {
    type: Number,
    required: true
  },
  userId: {
    type: Number,
    required: true
  },
  state: {
    type: String,
    enum: ['awaiting_ip', 'awaiting_port', 'awaiting_username', 'awaiting_auth', 'awaiting_password', 'awaiting_key_selection', 'awaiting_key_upload', 'awaiting_key_name', 'awaiting_rename_key'],
    required: true
  },
  tempData: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

sessionSchema.index({ chatId: 1, topicId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('Session', sessionSchema);

