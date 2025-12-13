function getTopicKey(chatId, topicId) {
  return `${chatId}_${topicId}`;
}

function parseConnectCommand(text) {
  const match = text.match(/^\/connect(?:@\w+)?(?:\s+(?:(\w+)@)?([^\s:]+)(?::(\d+))?)?$/);
  if (!match) return null;

  const [, username, ip, port] = match;
  return {
    username: username || null,
    ip: ip || null,
    port: port ? parseInt(port) : null
  };
}

function splitMessage(text, maxLength = 4000) {
  if (text.length <= maxLength) {
    return [text];
  }

  const messages = [];
  let currentMessage = '';
  const lines = text.split('\n');

  for (const line of lines) {
    if ((currentMessage + line + '\n').length > maxLength) {
      if (currentMessage) {
        messages.push(currentMessage);
        currentMessage = '';
      }
      
      if (line.length > maxLength) {
        for (let i = 0; i < line.length; i += maxLength) {
          messages.push(line.substring(i, i + maxLength));
        }
      } else {
        currentMessage = line + '\n';
      }
    } else {
      currentMessage += line + '\n';
    }
  }

  if (currentMessage) {
    messages.push(currentMessage);
  }

  return messages;
}

function formatOutput(output, maxLength = 4000) {
  const formatted = `\`\`\`bash\n${output}\n\`\`\``;
  
  if (formatted.length <= maxLength) {
    return [formatted];
  }

  const messages = splitMessage(output, maxLength - 10);
  return messages.map(msg => `\`\`\`bash\n${msg}\n\`\`\``);
}

async function checkTopicSupport(ctx) {
  const chat = await ctx.getChat();
  return chat.type === 'supergroup' && chat.is_forum === true;
}

module.exports = {
  getTopicKey,
  parseConnectCommand,
  splitMessage,
  formatOutput,
  checkTopicSupport
};

