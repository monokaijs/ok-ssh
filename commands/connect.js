const Server = require('../models/Server');
const Session = require('../models/Session');
const SSHKey = require('../models/SSHKey');
const sshManager = require('../utils/sshManager');
const { parseConnectCommand, checkTopicSupport, getTopicKey } = require('../utils/helpers');

async function connectCommand(ctx) {
  const userId = ctx.from.id;
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id || 0;

  const isTopicSupported = await checkTopicSupport(ctx);
  if (!isTopicSupported) {
    return ctx.reply('❌ This chat does not support topics. Please enable topics in your supergroup settings.');
  }

  const parsed = parseConnectCommand(ctx.message.text);
  
  if (!parsed) {
    return ctx.reply('Invalid format. Use:\n/connect [username]@[ip]:[port]\nor just /connect for interactive mode');
  }

  if (parsed.ip) {
    await Session.findOneAndUpdate(
      { chatId, topicId, userId },
      { 
        state: 'awaiting_username',
        tempData: {
          ip: parsed.ip,
          port: parsed.port || 22,
          username: parsed.username
        },
        updatedAt: Date.now()
      },
      { upsert: true }
    );

    if (parsed.username) {
      return handleUsernameProvided(ctx, parsed.username);
    } else {
      return ctx.reply('Please enter the username:');
    }
  } else {
    await Session.findOneAndUpdate(
      { chatId, topicId, userId },
      { 
        state: 'awaiting_ip',
        tempData: {},
        updatedAt: Date.now()
      },
      { upsert: true }
    );

    return ctx.reply('Please enter the server IP address:');
  }
}

async function handleConnectionFlow(ctx) {
  const userId = ctx.from.id;
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id || 0;

  const session = await Session.findOne({ chatId, topicId, userId });
  if (!session) return false;

  const text = ctx.message.text;

  switch (session.state) {
    case 'awaiting_ip':
      session.tempData.ip = text;
      session.state = 'awaiting_port';
      await session.save();
      await ctx.reply('Please enter the port number (default: 22):');
      return true;

    case 'awaiting_port':
      const port = parseInt(text) || 22;
      session.tempData.port = port;
      session.state = 'awaiting_username';
      await session.save();
      await ctx.reply('Please enter the username:');
      return true;

    case 'awaiting_username':
      return handleUsernameProvided(ctx, text);

    case 'awaiting_password':
      return handlePasswordProvided(ctx, text);

    case 'awaiting_key_selection':
      return false;

    default:
      return false;
  }
}

async function handleUsernameProvided(ctx, username) {
  const userId = ctx.from.id;
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id || 0;

  const session = await Session.findOne({ chatId, topicId, userId });
  session.tempData.username = username;
  session.state = 'awaiting_auth';
  await session.save();

  const keys = await SSHKey.find({ userId });

  const keyboard = [
    [{ text: '🔑 Password', callback_data: 'auth_password' }]
  ];

  if (keys.length > 0) {
    keyboard.push([{ text: '🔐 SSH Key', callback_data: 'auth_key' }]);
  }

  await ctx.reply('Select authentication method:', {
    reply_markup: {
      inline_keyboard: keyboard
    }
  });

  return true;
}

async function handleAuthMethodCallback(ctx) {
  const callbackData = ctx.callbackQuery.data;
  const userId = ctx.from.id;
  const chatId = ctx.callbackQuery.message.chat.id;
  const topicId = ctx.callbackQuery.message.message_thread_id || 0;

  const session = await Session.findOne({ chatId, topicId, userId });
  if (!session) {
    return ctx.answerCbQuery('Session expired');
  }

  if (callbackData === 'auth_password') {
    session.state = 'awaiting_password';
    session.tempData.authMethod = 'password';
    await session.save();
    await ctx.deleteMessage();
    await ctx.reply('Please enter the password:');
    await ctx.answerCbQuery();
  } else if (callbackData === 'auth_key') {
    const keys = await SSHKey.find({ userId });
    
    const keyboard = keys.map(key => [{
      text: key.name,
      callback_data: `select_key_${key._id}`
    }]);

    keyboard.push([{ text: '❌ Cancel', callback_data: 'cancel_key_selection' }]);

    session.state = 'awaiting_key_selection';
    session.tempData.authMethod = 'key';
    await session.save();

    await ctx.deleteMessage();
    await ctx.reply('Select an SSH key:', {
      reply_markup: {
        inline_keyboard: keyboard
      }
    });
    await ctx.answerCbQuery();
  }
}

async function handlePasswordProvided(ctx, password) {
  const userId = ctx.from.id;
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id || 0;

  const session = await Session.findOne({ chatId, topicId, userId });
  if (!session) return false;

  await ctx.telegram.deleteMessage(chatId, ctx.message.message_id);

  const { ip, port, username } = session.tempData;

  await ctx.reply('Connecting to server...');

  try {
    const topicKey = getTopicKey(chatId, topicId);
    await sshManager.connect(topicKey, {
      host: ip,
      port,
      username,
      password
    });

    const topic = await ctx.telegram.createForumTopic(chatId, `${username}@${ip}:${port}`);

    await Server.create({
      userId,
      chatId,
      topicId: topic.message_thread_id,
      ip,
      port,
      username,
      authMethod: 'password',
      currentPwd: '~'
    });

    await Session.deleteOne({ chatId, topicId, userId });

    await ctx.telegram.sendMessage(chatId, `✅ Connected successfully!\n\nServer: ${username}@${ip}:${port}\nYou can now send commands in this topic.`, {
      message_thread_id: topic.message_thread_id
    });

    return true;
  } catch (error) {
    await ctx.reply(`❌ Connection failed: ${error.message}`);
    await Session.deleteOne({ chatId, topicId, userId });
    return true;
  }
}

async function handleKeySelectionCallback(ctx) {
  const callbackData = ctx.callbackQuery.data;
  const userId = ctx.from.id;
  const chatId = ctx.callbackQuery.message.chat.id;
  const topicId = ctx.callbackQuery.message.message_thread_id || 0;

  if (callbackData === 'cancel_key_selection') {
    await Session.deleteOne({ chatId, topicId, userId });
    await ctx.deleteMessage();
    return ctx.answerCbQuery('Cancelled');
  }

  const keyId = callbackData.replace('select_key_', '');
  const session = await Session.findOne({ chatId, topicId, userId });
  if (!session) {
    return ctx.answerCbQuery('Session expired');
  }

  const key = await SSHKey.findById(keyId);
  if (!key) {
    return ctx.answerCbQuery('Key not found');
  }

  await ctx.deleteMessage();
  await ctx.answerCbQuery();
  await ctx.reply('Connecting to server...');

  const { ip, port, username } = session.tempData;

  try {
    const topicKey = getTopicKey(chatId, topicId);
    await sshManager.connect(topicKey, {
      host: ip,
      port,
      username,
      privateKey: key.privateKey,
      passphrase: key.passphrase
    });

    const topic = await ctx.telegram.createForumTopic(chatId, `${username}@${ip}:${port}`);
    const newTopicKey = getTopicKey(chatId, topic.message_thread_id);

    const oldConn = sshManager.getConnection(topicKey);
    sshManager.connections.set(newTopicKey, oldConn);
    sshManager.connections.delete(topicKey);

    await Server.create({
      userId,
      chatId,
      topicId: topic.message_thread_id,
      ip,
      port,
      username,
      authMethod: 'key',
      sshKeyId: key._id,
      currentPwd: '~'
    });

    await Session.deleteOne({ chatId, topicId, userId });

    await ctx.telegram.sendMessage(chatId, `✅ Connected successfully!\n\nServer: ${username}@${ip}:${port}\nYou can now send commands in this topic.`, {
      message_thread_id: topic.message_thread_id
    });
  } catch (error) {
    await ctx.reply(`❌ Connection failed: ${error.message}`);
    await Session.deleteOne({ chatId, topicId, userId });
  }
}

module.exports = {
  connectCommand,
  handleConnectionFlow,
  handleAuthMethodCallback,
  handleKeySelectionCallback
};

