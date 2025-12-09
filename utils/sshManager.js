const { Client } = require('ssh2');

class SSHManager {
  constructor() {
    this.connections = new Map();
  }

  async connect(topicKey, config) {
    return new Promise((resolve, reject) => {
      const conn = new Client();
      
      conn.on('ready', () => {
        this.connections.set(topicKey, conn);
        resolve(conn);
      });

      conn.on('error', (err) => {
        reject(err);
      });

      conn.on('close', () => {
        this.connections.delete(topicKey);
      });

      conn.connect(config);
    });
  }

  getConnection(topicKey) {
    return this.connections.get(topicKey);
  }

  disconnect(topicKey) {
    const conn = this.connections.get(topicKey);
    if (conn) {
      conn.end();
      this.connections.delete(topicKey);
    }
  }

  async executeCommand(topicKey, command, pwd = null) {
    const conn = this.getConnection(topicKey);
    if (!conn) {
      throw new Error('No active SSH connection');
    }

    return new Promise((resolve, reject) => {
      const fullCommand = pwd ? `cd ${pwd} && ${command}` : command;

      conn.exec(fullCommand, (err, stream) => {
        if (err) return reject(err);

        let stdout = '';
        let stderr = '';

        stream.on('close', (code, signal) => {
          resolve({ stdout, stderr, code, signal });
        });

        stream.on('data', (data) => {
          stdout += data.toString();
        });

        stream.stderr.on('data', (data) => {
          stderr += data.toString();
        });
      });
    });
  }

  async downloadFile(topicKey, remotePath, pwd = '~') {
    const conn = this.getConnection(topicKey);
    if (!conn) {
      throw new Error('No active SSH connection');
    }

    return new Promise((resolve, reject) => {
      const fullPath = remotePath.startsWith('/') ? remotePath : `${pwd}/${remotePath}`;
      
      conn.sftp((err, sftp) => {
        if (err) return reject(err);

        sftp.readFile(fullPath, (err, data) => {
          if (err) return reject(err);
          resolve(data);
        });
      });
    });
  }

  async uploadFile(topicKey, buffer, remotePath, pwd = '~') {
    const conn = this.getConnection(topicKey);
    if (!conn) {
      throw new Error('No active SSH connection');
    }

    return new Promise((resolve, reject) => {
      const fullPath = remotePath.startsWith('/') ? remotePath : `${pwd}/${remotePath}`;
      
      conn.sftp((err, sftp) => {
        if (err) return reject(err);

        sftp.writeFile(fullPath, buffer, (err) => {
          if (err) return reject(err);
          resolve();
        });
      });
    });
  }
}

module.exports = new SSHManager();

