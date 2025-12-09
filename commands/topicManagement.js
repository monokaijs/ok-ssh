const Server = require('../models/Server');

async function renameTopicCommand(ctx) {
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
    return ctx.reply(
      `Current topic name: \`${server.username}@${server.ip}:${server.port}\`\n\n` +
      'Usage: `/name <new_topic_name>`\n\n' +
      'Example: `/name Production Server`',
      { parse_mode: 'Markdown' }
    );
  }

  const newName = args.join(' ');

  try {
    await ctx.telegram.editForumTopic(chatId, topicId, {
      name: newName
    });

    await ctx.reply(`✅ Topic renamed to "${newName}"`);
  } catch (error) {
    await ctx.reply(`❌ Failed to rename topic: ${error.message}`);
  }
}

module.exports = {
  renameTopicCommand
};

