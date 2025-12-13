async function helpCommand(ctx) {
  const helpText = `🤖 <b>SSH Server Manager Bot</b>

<b>📡 Connection Commands:</b>
/connect - Connect to an SSH server
  • Interactive: /connect (bot will ask for details)
  • Quick: /connect user@192.168.1.100:22

/disconnect - Disconnect from current server

<b>🔑 SSH Key Management:</b>
/addkey - Add a new SSH private key
/listkeys - List all your stored SSH keys
/deletekey - Delete a stored SSH key
/renamekey - Rename a stored SSH key

<b>💻 Terminal Commands:</b>
Once connected, send any command in the topic:
  • ls -la
  • cd /var/www
  • cat file.txt

/pwd - Show current working directory

<b>📁 File Transfer:</b>
/download &lt;path&gt; - Download a file from server
/upload - Show upload instructions

<b>📝 Topic Management:</b>
/name &lt;new name&gt; - Rename the current server topic

<b>ℹ️ Other Commands:</b>
/start - Show welcome message
/help - Show this help message

<b>Requirements:</b>
• Telegram Supergroup with Topics enabled
• Bot must be admin with Manage Topics permission`;

  await ctx.reply(helpText, { parse_mode: 'HTML' });
}

module.exports = { helpCommand };

