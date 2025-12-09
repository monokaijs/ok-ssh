const Server = require('../models/Server');
const sshManager = require('../utils/sshManager');
const { getTopicKey, formatOutput } = require('../utils/helpers');

async function handleTerminalCommand(ctx) {
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id;
  
  if (!topicId) return false;

  const server = await Server.findOne({ chatId, topicId });
  if (!server) return false;

  const command = ctx.message.text;
  const topicKey = getTopicKey(chatId, topicId);

  let conn = sshManager.getConnection(topicKey);
  
  if (!conn) {
    if (server.authMethod === 'password') {
      return ctx.reply('❌ Connection lost. Please reconnect using /connect command.');
    }
    
    const SSHKey = require('../models/SSHKey');
    const key = await SSHKey.findById(server.sshKeyId);
    
    if (!key) {
      return ctx.reply('❌ SSH key not found. Please reconnect using /connect command.');
    }

    try {
      await sshManager.connect(topicKey, {
        host: server.ip,
        port: server.port,
        username: server.username,
        privateKey: key.privateKey,
        passphrase: key.passphrase
      });
      conn = sshManager.getConnection(topicKey);
    } catch (error) {
      return ctx.reply(`❌ Reconnection failed: ${error.message}`);
    }
  }

  const statusMsg = await ctx.reply('⏳ Executing...');

  try {
    const trimmedCommand = command.trim();
    const isCdCommand = trimmedCommand === 'cd' || trimmedCommand.startsWith('cd ') || trimmedCommand.startsWith('cd\t');

    let commandToExecute = command;
    if (isCdCommand) {
      commandToExecute = `${command} && pwd`;
    }

    const result = await sshManager.executeCommand(topicKey, commandToExecute, server.currentPwd);

    let output = result.stdout || result.stderr || 'Command executed with no output';

    if (isCdCommand && result.code === 0 && result.stdout) {
      const lines = result.stdout.trim().split('\n');
      const newPwd = lines[lines.length - 1].trim();

      if (newPwd && newPwd.startsWith('/')) {
        server.currentPwd = newPwd;
        await server.save();
      }

      if (lines.length > 1) {
        output = lines.slice(0, -1).join('\n');
      } else {
        output = '';
      }
    }

    if (result.code !== 0 && result.stderr) {
      output = `Exit code: ${result.code}\n\n${result.stderr}`;
    }

    if (!output) {
      output = 'Command executed successfully';
    }

    const messages = formatOutput(output);

    await ctx.telegram.editMessageText(
      chatId,
      statusMsg.message_id,
      null,
      messages[0],
      { parse_mode: 'Markdown' }
    );

    for (let i = 1; i < messages.length; i++) {
      await ctx.telegram.sendMessage(chatId, messages[i], {
        message_thread_id: topicId,
        parse_mode: 'Markdown'
      });
    }

  } catch (error) {
    await ctx.telegram.editMessageText(
      chatId,
      statusMsg.message_id,
      null,
      `❌ Error: ${error.message}`
    );
  }

  return true;
}

async function disconnectCommand(ctx) {
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id;
  
  if (!topicId) {
    return ctx.reply('This command must be used in a server topic.');
  }

  const server = await Server.findOne({ chatId, topicId });
  if (!server) {
    return ctx.reply('No active connection in this topic.');
  }

  const topicKey = getTopicKey(chatId, topicId);
  sshManager.disconnect(topicKey);
  
  await Server.deleteOne({ chatId, topicId });
  
  await ctx.reply('✅ Disconnected from server. This topic can now be closed.');
}

async function pwdCommand(ctx) {
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id;
  
  if (!topicId) {
    return ctx.reply('This command must be used in a server topic.');
  }

  const server = await Server.findOne({ chatId, topicId });
  if (!server) {
    return ctx.reply('No active connection in this topic.');
  }

  await ctx.reply(`Current directory: \`${server.currentPwd}\``, { parse_mode: 'Markdown' });
}

module.exports = {
  handleTerminalCommand,
  disconnectCommand,
  pwdCommand
};

