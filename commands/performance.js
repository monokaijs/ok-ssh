const Server = require('../models/Server');
const sshManager = require('../utils/sshManager');
const { getTopicKey } = require('../utils/helpers');

const activeMonitors = new Map();

function createProgressBar(percent, length = 10) {
  const filled = Math.round((percent / 100) * length);
  const empty = length - filled;
  return '█'.repeat(filled) + '░'.repeat(empty);
}

async function getPerformanceStats(topicKey) {
  const cmd = `cpu=$(top -bn1 | grep "Cpu(s)" | awk '{print $2}' | cut -d'%' -f1 2>/dev/null || echo "0"); mem_percent=$(free | awk '/^Mem:/{printf "%.0f", $3/$2*100}'); echo "$cpu|$mem_percent"`;
  const result = await sshManager.executeCommand(topicKey, cmd);
  if (result.code !== 0) throw new Error(result.stderr || 'Failed to get stats');

  const parts = result.stdout.trim().split('|');
  return {
    cpu: parseFloat(parts[0]) || 0,
    mem: parseFloat(parts[1]) || 0
  };
}

function buildPerfMessage(stats) {
  const cpuBar = createProgressBar(stats.cpu);
  const memBar = createProgressBar(stats.mem);
  return `📊 CPU ${cpuBar} ${stats.cpu.toFixed(0)}% | RAM ${memBar} ${stats.mem.toFixed(0)}%`;
}

async function perfCommand(ctx) {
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
  const monitorKey = `${chatId}_${topicId}`;

  if (activeMonitors.has(monitorKey)) {
    return ctx.reply('Performance monitor is already running. Use /stopperf to stop it.');
  }

  const conn = sshManager.getConnection(topicKey);
  if (!conn) {
    return ctx.reply('❌ Connection lost. Please reconnect using /connect command.');
  }

  const statusMsg = await ctx.reply('⏳ Starting performance monitor...');

  try {
    const stats = await getPerformanceStats(topicKey);
    const message = buildPerfMessage(stats);

    await ctx.telegram.editMessageText(chatId, statusMsg.message_id, null, message, {
      message_thread_id: topicId
    });

    await ctx.telegram.pinChatMessage(chatId, statusMsg.message_id);

    const intervalId = setInterval(async () => {
      try {
        const conn = sshManager.getConnection(topicKey);
        if (!conn) {
          clearInterval(intervalId);
          activeMonitors.delete(monitorKey);
          return;
        }
        const stats = await getPerformanceStats(topicKey);
        const message = buildPerfMessage(stats);
        await ctx.telegram.editMessageText(chatId, statusMsg.message_id, null, message, {
          message_thread_id: topicId
        });
      } catch (error) {
        clearInterval(intervalId);
        activeMonitors.delete(monitorKey);
      }
    }, 5000);

    activeMonitors.set(monitorKey, { intervalId, messageId: statusMsg.message_id });
  } catch (error) {
    await ctx.telegram.editMessageText(chatId, statusMsg.message_id, null, `❌ Error: ${error.message}`);
  }
}

async function stopPerfCommand(ctx) {
  const chatId = ctx.chat.id;
  const topicId = ctx.message.message_thread_id;
  const monitorKey = `${chatId}_${topicId}`;

  const monitor = activeMonitors.get(monitorKey);
  if (!monitor) {
    return ctx.reply('No performance monitor is running in this topic.');
  }

  clearInterval(monitor.intervalId);
  activeMonitors.delete(monitorKey);

  try {
    await ctx.telegram.unpinChatMessage(chatId, monitor.messageId);
  } catch (e) {}

  await ctx.reply('✅ Performance monitor stopped.');
}

module.exports = { perfCommand, stopPerfCommand };

