async function helpCommand(ctx) {
  const helpText = `
🤖 *SSH Server Manager Bot*

*Connection Commands:*
/connect - Connect to an SSH server
  • Interactive: \`/connect\` (bot will ask for details)
  • Quick: \`/connect username@192.168.1.100:22\`
  • Quick: \`/connect 192.168.1.100:22\`

/disconnect - Disconnect from current server (use in topic)

*SSH Key Management:*
/addkey - Add a new SSH private key
  • Upload the key file directly (choose name after), or
  • Send as text:
  \`\`\`
  KeyName
  -----BEGIN OPENSSH PRIVATE KEY-----
  ...
  -----END OPENSSH PRIVATE KEY-----
  \`\`\`

/listkeys - List all your stored SSH keys
/deletekey - Delete a stored SSH key
/renamekey - Rename a stored SSH key

*Terminal Commands:*
Once connected, send any command in the server's topic:
  • \`ls -la\`
  • \`cd /var/www\`
  • \`cat file.txt\`
  • \`systemctl status nginx\`

/pwd - Show current working directory

*File Transfer:*
/download <path> - Download a file from server
  • Absolute: \`/download /etc/nginx/nginx.conf\`
  • Relative: \`/download config.json\`

/upload - Show upload instructions
  • Simply send a file to the topic to upload it

*Topic Management:*
/name <new_name> - Rename the current server topic
  • Example: \`/name Production Server\`

*Other Commands:*
/start - Show welcome message
/help - Show this help message

*Requirements:*
• Telegram Supergroup with Topics enabled
• Bot must be admin with "Manage Topics" permission

*How It Works:*
1. Use /connect to establish SSH connection
2. Bot creates a new topic for that server
3. Send commands in the topic to execute them
4. Files sent to topic are uploaded to current directory
5. Use /disconnect when done

*Note:* The bot maintains your current working directory, so relative paths work correctly.
`;

  await ctx.reply(helpText, { parse_mode: 'Markdown' });
}

module.exports = { helpCommand };

