const mongoose = require('mongoose');

const sshKeySchema = new mongoose.Schema({
  userId: {
    type: Number,
    required: true,
    index: true
  },
  name: {
    type: String,
    required: true
  },
  privateKey: {
    type: String,
    required: true
  },
  passphrase: {
    type: String
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

sshKeySchema.index({ userId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('SSHKey', sshKeySchema);

