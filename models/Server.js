const mongoose = require('mongoose');

const serverSchema = new mongoose.Schema({
  userId: {
    type: Number,
    required: true,
    index: true
  },
  chatId: {
    type: Number,
    required: true
  },
  topicId: {
    type: Number,
    required: true,
    index: true
  },
  ip: {
    type: String,
    required: true
  },
  port: {
    type: Number,
    required: true,
    default: 22
  },
  username: {
    type: String,
    required: true
  },
  authMethod: {
    type: String,
    enum: ['password', 'key'],
    required: true
  },
  sshKeyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'SSHKey'
  },
  currentPwd: {
    type: String,
    default: '~'
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

serverSchema.index({ chatId: 1, topicId: 1 }, { unique: true });

module.exports = mongoose.model('Server', serverSchema);

