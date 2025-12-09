const SSHKey = require('../models/SSHKey');
const Session = require('../models/Session');

async function addKeyCommand(ctx) {
  const userId = ctx.from.id;
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id || 0;

  await ctx.reply(
    'Please send your SSH private key.\n\n' +
    '*Option 1:* Upload the key file directly (you can rename it after)\n' +
    '*Option 2:* Send as text in this format:\n' +
    '```\nKEY_NAME\n-----BEGIN OPENSSH PRIVATE KEY-----\n...\n-----END OPENSSH PRIVATE KEY-----\n```',
    { parse_mode: 'Markdown' }
  );

  await Session.findOneAndUpdate(
    { chatId, topicId, userId },
    {
      state: 'awaiting_key_upload',
      tempData: {},
      updatedAt: Date.now()
    },
    { upsert: true }
  );
}

async function listKeysCommand(ctx) {
  const userId = ctx.from.id;
  const keys = await SSHKey.find({ userId });

  if (keys.length === 0) {
    return ctx.reply('You have no stored SSH keys.\n\nUse /addkey to add a new key.');
  }

  const keyList = keys.map((key, idx) => 
    `${idx + 1}. ${key.name} (added ${key.createdAt.toLocaleDateString()})`
  ).join('\n');

  await ctx.reply(`Your SSH keys:\n\n${keyList}\n\nUse /deletekey to remove a key.`);
}

async function deleteKeyCommand(ctx) {
  const userId = ctx.from.id;
  const keys = await SSHKey.find({ userId });

  if (keys.length === 0) {
    return ctx.reply('You have no stored SSH keys.');
  }

  const keyboard = keys.map(key => [{
    text: key.name,
    callback_data: `delete_key_${key._id}`
  }]);

  keyboard.push([{ text: '❌ Cancel', callback_data: 'cancel_delete_key' }]);

  await ctx.reply('Select a key to delete:', {
    reply_markup: {
      inline_keyboard: keyboard
    }
  });
}

async function handleKeyUpload(ctx) {
  const userId = ctx.from.id;
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id || 0;

  const session = await Session.findOne({ chatId, topicId, userId, state: 'awaiting_key_upload' });
  if (!session) return;

  const text = ctx.message.text;
  const lines = text.split('\n');

  if (lines.length < 2) {
    return ctx.reply('Invalid format. Please send:\n```\nKEY_NAME\n-----BEGIN OPENSSH PRIVATE KEY-----\n...\n-----END OPENSSH PRIVATE KEY-----\n```', { parse_mode: 'Markdown' });
  }

  const name = lines[0].trim();
  const privateKey = lines.slice(1).join('\n');

  if (!privateKey.includes('BEGIN') || !privateKey.includes('PRIVATE KEY')) {
    return ctx.reply('Invalid private key format. Please ensure you send a valid SSH private key.');
  }

  try {
    await SSHKey.create({
      userId,
      name,
      privateKey
    });

    await Session.deleteOne({ chatId, topicId, userId });
    await ctx.reply(`✅ SSH key "${name}" saved successfully!`);
  } catch (error) {
    if (error.code === 11000) {
      await ctx.reply(`❌ A key with the name "${name}" already exists. Please use a different name.`);
    } else {
      await ctx.reply('❌ Failed to save SSH key. Please try again.');
    }
  }
}

async function handleKeyFileUpload(ctx) {
  const userId = ctx.from.id;
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id || 0;

  const session = await Session.findOne({ chatId, topicId, userId, state: 'awaiting_key_upload' });
  if (!session) return false;

  const document = ctx.message.document;
  if (!document) return false;

  try {
    const fileLink = await ctx.telegram.getFileLink(document.file_id);
    const response = await fetch(fileLink.href);
    const privateKey = await response.text();

    if (!privateKey.includes('BEGIN') || !privateKey.includes('PRIVATE KEY')) {
      await ctx.reply('❌ Invalid private key format. Please ensure you upload a valid SSH private key file.');
      return true;
    }

    const defaultName = document.file_name.replace(/\.(pem|key|txt)$/i, '');

    session.state = 'awaiting_key_name';
    session.tempData = { privateKey, defaultName };
    await session.save();

    const keyboard = [
      [{ text: `✅ Use "${defaultName}"`, callback_data: 'use_default_key_name' }],
      [{ text: '✏️ Enter custom name', callback_data: 'enter_custom_key_name' }]
    ];

    await ctx.reply(`Key file received!\n\nDefault name: \`${defaultName}\`\n\nChoose an option:`, {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: keyboard }
    });
  } catch (error) {
    await ctx.reply('❌ Failed to process key file. Please try again.');
  }

  return true;
}

async function handleDeleteKeyCallback(ctx) {
  const callbackData = ctx.callbackQuery.data;

  if (callbackData === 'cancel_delete_key') {
    await ctx.deleteMessage();
    return ctx.answerCbQuery('Cancelled');
  }

  const keyId = callbackData.replace('delete_key_', '');
  const userId = ctx.from.id;

  try {
    const key = await SSHKey.findOneAndDelete({ _id: keyId, userId });
    
    if (key) {
      await ctx.deleteMessage();
      await ctx.answerCbQuery('Key deleted');
      await ctx.reply(`✅ SSH key "${key.name}" deleted successfully.`);
    } else {
      await ctx.answerCbQuery('Key not found');
    }
  } catch (error) {
    await ctx.answerCbQuery('Error deleting key');
  }
}

async function handleKeyNameCallback(ctx) {
  const callbackData = ctx.callbackQuery.data;
  const userId = ctx.from.id;
  const chatId = ctx.callbackQuery.message.chat.id;
  const topicId = ctx.callbackQuery.message.message_thread_id || 0;

  const session = await Session.findOne({ chatId, topicId, userId, state: 'awaiting_key_name' });
  if (!session) {
    return ctx.answerCbQuery('Session expired');
  }

  if (callbackData === 'use_default_key_name') {
    const { privateKey, defaultName } = session.tempData;

    try {
      await SSHKey.create({
        userId,
        name: defaultName,
        privateKey
      });

      await Session.deleteOne({ chatId, topicId, userId });
      await ctx.deleteMessage();
      await ctx.reply(`✅ SSH key "${defaultName}" saved successfully!`);
      await ctx.answerCbQuery();
    } catch (error) {
      if (error.code === 11000) {
        await ctx.answerCbQuery('Name already exists');
        await ctx.reply(`❌ A key with the name "${defaultName}" already exists. Please enter a custom name:`);
        session.state = 'awaiting_key_name';
        session.tempData = { ...session.tempData, useCustomName: true };
        session.markModified('tempData');
        await session.save();
      } else {
        await ctx.answerCbQuery('Error saving key');
        await ctx.reply('❌ Failed to save SSH key. Please try again.');
        await Session.deleteOne({ chatId, topicId, userId });
      }
    }
  } else if (callbackData === 'enter_custom_key_name') {
    session.tempData = { ...session.tempData, useCustomName: true };
    session.markModified('tempData');
    await session.save();
    await ctx.deleteMessage();
    await ctx.reply('Please enter a custom name for this SSH key:');
    await ctx.answerCbQuery();
  }
}

async function handleKeyNameInput(ctx) {
  const userId = ctx.from.id;
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id || 0;

  const session = await Session.findOne({ chatId, topicId, userId, state: 'awaiting_key_name' });
  if (!session || !session.tempData.useCustomName) return false;

  const customName = ctx.message.text.trim();
  const { privateKey } = session.tempData;

  if (!customName) {
    await ctx.reply('❌ Name cannot be empty. Please enter a valid name:');
    return true;
  }

  try {
    await SSHKey.create({
      userId,
      name: customName,
      privateKey
    });

    await Session.deleteOne({ chatId, topicId, userId });
    await ctx.reply(`✅ SSH key "${customName}" saved successfully!`);
  } catch (error) {
    if (error.code === 11000) {
      await ctx.reply(`❌ A key with the name "${customName}" already exists. Please enter a different name:`);
    } else {
      await ctx.reply('❌ Failed to save SSH key. Please try again.');
      await Session.deleteOne({ chatId, topicId, userId });
    }
  }

  return true;
}

async function renameKeyCommand(ctx) {
  const userId = ctx.from.id;
  const keys = await SSHKey.find({ userId });

  if (keys.length === 0) {
    return ctx.reply('You have no stored SSH keys.');
  }

  const keyboard = keys.map(key => [{
    text: key.name,
    callback_data: `rename_key_${key._id}`
  }]);

  keyboard.push([{ text: '❌ Cancel', callback_data: 'cancel_rename_key' }]);

  await ctx.reply('Select a key to rename:', {
    reply_markup: {
      inline_keyboard: keyboard
    }
  });
}

async function handleRenameKeyCallback(ctx) {
  const callbackData = ctx.callbackQuery.data;
  const userId = ctx.from.id;
  const chatId = ctx.callbackQuery.message.chat.id;
  const topicId = ctx.callbackQuery.message.message_thread_id || 0;

  if (callbackData === 'cancel_rename_key') {
    await ctx.deleteMessage();
    return ctx.answerCbQuery('Cancelled');
  }

  const keyId = callbackData.replace('rename_key_', '');
  const key = await SSHKey.findOne({ _id: keyId, userId });

  if (!key) {
    return ctx.answerCbQuery('Key not found');
  }

  await Session.findOneAndUpdate(
    { chatId, topicId, userId },
    {
      state: 'awaiting_rename_key',
      tempData: { keyId, oldName: key.name },
      updatedAt: Date.now()
    },
    { upsert: true }
  );

  await ctx.deleteMessage();
  await ctx.reply(`Current name: \`${key.name}\`\n\nPlease enter the new name:`, { parse_mode: 'Markdown' });
  await ctx.answerCbQuery();
}

async function handleRenameKeyInput(ctx) {
  const userId = ctx.from.id;
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id || 0;

  const session = await Session.findOne({ chatId, topicId, userId, state: 'awaiting_rename_key' });
  if (!session) return false;

  const newName = ctx.message.text.trim();
  const { keyId, oldName } = session.tempData;

  if (!newName) {
    await ctx.reply('❌ Name cannot be empty. Please enter a valid name:');
    return true;
  }

  try {
    await SSHKey.findByIdAndUpdate(keyId, { name: newName });
    await Session.deleteOne({ chatId, topicId, userId });
    await ctx.reply(`✅ SSH key renamed from "${oldName}" to "${newName}"!`);
  } catch (error) {
    if (error.code === 11000) {
      await ctx.reply(`❌ A key with the name "${newName}" already exists. Please enter a different name:`);
    } else {
      await ctx.reply('❌ Failed to rename SSH key. Please try again.');
      await Session.deleteOne({ chatId, topicId, userId });
    }
  }

  return true;
}

module.exports = {
  addKeyCommand,
  listKeysCommand,
  deleteKeyCommand,
  handleKeyUpload,
  handleKeyFileUpload,
  handleDeleteKeyCallback,
  handleKeyNameCallback,
  handleKeyNameInput,
  renameKeyCommand,
  handleRenameKeyCallback,
  handleRenameKeyInput
};

