require('dotenv').config();
const { Telegraf } = require('telegraf');
const connectDB = require('./config/database');
const Session = require('./models/Session');

const { connectCommand, handleConnectionFlow, handleAuthMethodCallback, handleKeySelectionCallback } = require('./commands/connect');
const { addKeyCommand, listKeysCommand, deleteKeyCommand, renameKeyCommand, handleKeyUpload, handleKeyFileUpload, handleDeleteKeyCallback, handleKeyNameCallback, handleKeyNameInput, handleRenameKeyCallback, handleRenameKeyInput } = require('./commands/keyManagement');
const { handleTerminalCommand, disconnectCommand, pwdCommand } = require('./commands/terminal');
const { downloadCommand, handleFileUpload, uploadCommand } = require('./commands/fileTransfer');
const { helpCommand } = require('./commands/help');
const { renameTopicCommand } = require('./commands/topicManagement');
const { perfCommand, stopPerfCommand } = require('./commands/performance');

const bot = new Telegraf(process.env.BOT_TOKEN);

connectDB();

bot.start((ctx) => {
  ctx.reply(
    '🤖 *SSH Server Manager Bot*\n\n' +
    'Welcome! This bot helps you manage SSH server connections using Telegram Topics.\n\n' +
    '*Quick Start:*\n' +
    '1. Enable Topics in your supergroup\n' +
    '2. Use /connect to connect to a server\n' +
    '3. Execute commands in the created topic\n\n' +
    'Use /help to see all available commands.',
    { parse_mode: 'Markdown' }
  );
});

bot.command('help', helpCommand);
bot.command('connect', connectCommand);
bot.command('addkey', addKeyCommand);
bot.command('listkeys', listKeysCommand);
bot.command('deletekey', deleteKeyCommand);
bot.command('renamekey', renameKeyCommand);
bot.command('disconnect', disconnectCommand);
bot.command('pwd', pwdCommand);
bot.command('download', downloadCommand);
bot.command('upload', uploadCommand);
bot.command('name', renameTopicCommand);
bot.command('perf', perfCommand);
bot.command('stopperf', stopPerfCommand);

bot.action(/^auth_/, handleAuthMethodCallback);
bot.action(/^select_key_/, handleKeySelectionCallback);
bot.action('cancel_key_selection', handleKeySelectionCallback);
bot.action(/^delete_key_/, handleDeleteKeyCallback);
bot.action('cancel_delete_key', handleDeleteKeyCallback);
bot.action(/^use_default_key_name|enter_custom_key_name/, handleKeyNameCallback);
bot.action(/^rename_key_/, handleRenameKeyCallback);
bot.action('cancel_rename_key', handleRenameKeyCallback);

bot.on('document', async (ctx) => {
  const keyHandled = await handleKeyFileUpload(ctx);
  if (keyHandled) return;

  const fileHandled = await handleFileUpload(ctx);
  if (fileHandled) return;
});

bot.on('text', async (ctx) => {
  const userId = ctx.from.id;
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id || 0;

  const session = await Session.findOne({ chatId, topicId, userId });

  if (session && session.state === 'awaiting_key_upload') {
    return handleKeyUpload(ctx);
  }

  if (session && session.state === 'awaiting_key_name') {
    const handled = await handleKeyNameInput(ctx);
    if (handled) return;
  }

  if (session && session.state === 'awaiting_rename_key') {
    const handled = await handleRenameKeyInput(ctx);
    if (handled) return;
  }

  if (session) {
    const handled = await handleConnectionFlow(ctx);
    if (handled) return;
  }

  const terminalHandled = await handleTerminalCommand(ctx);
  if (terminalHandled) return;
});

bot.catch((err, ctx) => {
  console.error('Bot error:', err);
  ctx.reply('❌ An error occurred. Please try again.');
});

bot.launch().then(async () => {
  const botInfo = await bot.telegram.getMe();
  bot.botInfo = botInfo;
  console.log(`Bot started successfully as @${botInfo.username}`);

  await bot.telegram.setMyCommands([
    { command: 'start', description: 'Start the bot and see welcome message' },
    { command: 'help', description: 'Show all available commands' },
    { command: 'connect', description: 'Connect to an SSH server' },
    { command: 'disconnect', description: 'Disconnect from current server' },
    { command: 'addkey', description: 'Add a new SSH private key' },
    { command: 'listkeys', description: 'List all your stored SSH keys' },
    { command: 'deletekey', description: 'Delete a stored SSH key' },
    { command: 'renamekey', description: 'Rename a stored SSH key' },
    { command: 'pwd', description: 'Show current working directory' },
    { command: 'download', description: 'Download a file from server' },
    { command: 'upload', description: 'Show upload instructions' },
    { command: 'name', description: 'Rename the current topic' },
    { command: 'perf', description: 'Show live server performance stats' },
    { command: 'stopperf', description: 'Stop performance monitoring' }
  ]);

  console.log('Bot commands registered with Telegram');
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
