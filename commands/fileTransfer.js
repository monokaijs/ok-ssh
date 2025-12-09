const Server = require('../models/Server');
const sshManager = require('../utils/sshManager');
const { getTopicKey } = require('../utils/helpers');
const path = require('path');

async function downloadCommand(ctx) {
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id;
  
  if (!topicId) {
    return ctx.reply('This command must be used in a server topic.');
  }

  const server = await Server.findOne({ chatId, topicId });
  if (!server) {
    return ctx.reply('No active connection in this topic.');
  }

  const args = ctx.message.text.split(' ').slice(1);
  if (args.length === 0) {
    return ctx.reply('Usage: /download <remote_path>');
  }

  const remotePath = args.join(' ');
  const topicKey = getTopicKey(chatId, topicId);

  const statusMsg = await ctx.reply('⏳ Downloading file...');

  try {
    const fileBuffer = await sshManager.downloadFile(topicKey, remotePath, server.currentPwd);
    
    const fileName = path.basename(remotePath);
    
    await ctx.telegram.deleteMessage(chatId, statusMsg.message_id);
    
    await ctx.replyWithDocument(
      { source: fileBuffer, filename: fileName },
      { 
        message_thread_id: topicId,
        caption: `✅ Downloaded: ${fileName}`
      }
    );
  } catch (error) {
    await ctx.telegram.editMessageText(
      chatId,
      statusMsg.message_id,
      null,
      `❌ Download failed: ${error.message}`
    );
  }
}

async function handleFileUpload(ctx) {
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id;
  
  if (!topicId) return false;

  const server = await Server.findOne({ chatId, topicId });
  if (!server) return false;

  const document = ctx.message.document;
  if (!document) return false;

  const statusMsg = await ctx.reply('⏳ Uploading file...');

  try {
    const fileLink = await ctx.telegram.getFileLink(document.file_id);
    const response = await fetch(fileLink.href);
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const remotePath = document.file_name;
    const topicKey = getTopicKey(chatId, topicId);

    await sshManager.uploadFile(topicKey, buffer, remotePath, server.currentPwd);

    await ctx.telegram.editMessageText(
      chatId,
      statusMsg.message_id,
      null,
      `✅ Uploaded: ${document.file_name} to ${server.currentPwd}/`
    );
  } catch (error) {
    await ctx.telegram.editMessageText(
      chatId,
      statusMsg.message_id,
      null,
      `❌ Upload failed: ${error.message}`
    );
  }

  return true;
}

async function uploadCommand(ctx) {
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id;
  
  if (!topicId) {
    return ctx.reply('This command must be used in a server topic.');
  }

  const server = await Server.findOne({ chatId, topicId });
  if (!server) {
    return ctx.reply('No active connection in this topic.');
  }

  await ctx.reply(
    `To upload a file, simply send it to this topic.\n\nIt will be uploaded to: \`${server.currentPwd}/\``,
    { parse_mode: 'Markdown' }
  );
}

module.exports = {
  downloadCommand,
  handleFileUpload,
  uploadCommand
};

