<template>
  <b-container fluid="xl" class="ai-assistant">
    <page-title
      :title="$t('aiAssistant.pageTitle')"
      :description="$t('aiAssistant.pageDescription')"
    />

    <!-- 连接配置 -->
    <b-card no-body class="mb-3">
      <b-card-header
        header-tag="header"
        class="d-flex justify-content-between align-items-center"
      >
        <span>{{ $t('aiAssistant.connection') }}</span>
        <b-button
          size="sm"
          variant="secondary"
          :disabled="testing"
          @click="testConnection"
        >
          {{ $t('aiAssistant.testConnection') }}
        </b-button>
      </b-card-header>
      <b-card-body>
        <b-row class="mb-2">
          <b-col md="5">
            <label>{{ $t('aiAssistant.agentUrl') }}</label>
            <b-form-input
              v-model="agentUrl"
              placeholder="https://<bmc-ip>:3000"
              @change="saveConfig"
            />
          </b-col>
          <b-col md="4">
            <label>{{ $t('aiAssistant.token') }}</label>
            <b-form-input
              v-model="token"
              type="password"
              @change="saveConfig"
            />
          </b-col>
          <b-col md="3">
            <label>{{ $t('aiAssistant.status') }}</label>
            <div :class="healthClass">{{ healthText }}</div>
          </b-col>
        </b-row>
      </b-card-body>
    </b-card>

    <!-- 消息区 -->
    <div ref="messages" class="messages mb-3">
      <div v-for="(msg, i) in messages" :key="i" :class="['msg', msg.role]">
        <div class="bubble">
          <div v-if="msg.tools && msg.tools.length" class="tools">
            <details v-for="(t, j) in msg.tools" :key="j">
              <summary>
                🛠 {{ t.tool }}
                <span v-if="t.durationMs" class="text-secondary"
                  >({{ t.durationMs }}ms)</span
                >
              </summary>
              <pre>{{ JSON.stringify(t.args, null, 2) }}</pre>
            </details>
          </div>
          <div class="text">
            {{ msg.text }}<span v-if="msg.streaming" class="cursor">▍</span>
          </div>
        </div>
      </div>
      <div v-if="messages.length === 0" class="text-secondary empty-hint">
        {{ $t('aiAssistant.emptyHint') }}
      </div>
    </div>

    <!-- 输入区 -->
    <b-input-group>
      <b-form-input
        v-model="inputText"
        :placeholder="$t('aiAssistant.inputPlaceholder')"
        :disabled="busy"
        @keyup.enter="send"
      />
      <b-input-group-append>
        <b-button
          variant="primary"
          :disabled="busy || !inputText"
          @click="send"
        >
          {{ busy ? $t('aiAssistant.thinking') : $t('aiAssistant.send') }}
        </b-button>
      </b-input-group-append>
    </b-input-group>
  </b-container>
</template>

<script>
export default {
  name: 'AiAssistant',
  data() {
    return {
      agentUrl:
        localStorage.getItem('bmc-agent-url') ||
        `https://${location.hostname}:3000`,
      token: localStorage.getItem('bmc-agent-token') || '',
      messages: [],
      inputText: '',
      busy: false,
      testing: false,
      healthText: this.$t('aiAssistant.statusUnknown'),
      healthClass: 'status-unknown',
    };
  },
  methods: {
    saveConfig() {
      localStorage.setItem('bmc-agent-url', this.agentUrl);
      localStorage.setItem('bmc-agent-token', this.token);
    },
    async testConnection() {
      this.saveConfig();
      this.testing = true;
      try {
        const r = await fetch(`${this.agentUrl}/healthz`, {
          signal: AbortSignal.timeout(8000),
        });
        const j = await r.json();
        this.healthText = `${this.$t('aiAssistant.statusOk')} (${j.provider}/${j.model})`;
        this.healthClass = 'status-ok';
      } catch (e) {
        this.healthText = this.$t('aiAssistant.statusFail');
        this.healthClass = 'status-fail';
        console.warn(
          'healthz failed — 若浏览器报证书错误(ERR_CERT_AUTHORITY_INVALID)，请先在新标签页直连',
          `${this.agentUrl}/healthz 并手动接受自签证书例外，再回来重试`,
        );
      } finally {
        this.testing = false;
      }
    },
    async send() {
      const message = this.inputText.trim();
      if (!message || this.busy) return;
      this.saveConfig();
      this.inputText = '';
      this.busy = true;
      this.messages.push({ role: 'user', text: message });
      const assistant = {
        role: 'assistant',
        text: '',
        tools: [],
        streaming: true,
      };
      this.messages.push(assistant);
      this.scrollBottom();
      try {
        const r = await fetch(`${this.agentUrl}/chat`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${this.token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ message }),
          signal: AbortSignal.timeout(300000),
        });
        if (!r.ok || !r.body) {
          const errText = await r.text().catch(() => '');
          throw new Error(`HTTP ${r.status} ${errText.slice(0, 200)}`);
        }
        const reader = r.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let idx;
          while ((idx = buffer.indexOf('\n\n')) >= 0) {
            const frame = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            this.handleSseFrame(frame, assistant);
          }
        }
      } catch (e) {
        assistant.text += `\n[连接错误] ${e.message}`;
        if (String(e).includes('CERT') || String(e).includes('certificate')) {
          assistant.text += ` — 请先在浏览器直连 ${this.agentUrl}/healthz 接受自签证书例外`;
        }
      } finally {
        assistant.streaming = false;
        this.busy = false;
        this.scrollBottom();
      }
    },
    handleSseFrame(frame, assistant) {
      let event = 'message';
      const dataLines = [];
      for (const line of frame.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) return;
      let data;
      try {
        data = JSON.parse(dataLines.join('\n'));
      } catch {
        return;
      }
      if (event === 'text') {
        assistant.text = data.content;
      } else if (event === 'tool') {
        assistant.tools.push({ tool: data.tool, args: data.args });
      } else if (event === 'tool_result') {
        const last = assistant.tools[assistant.tools.length - 1];
        if (last) last.durationMs = data.durationMs;
      } else if (event === 'error') {
        assistant.text += `\n[agent 错误] ${data.error}`;
      }
      this.scrollBottom();
    },
    scrollBottom() {
      this.$nextTick(() => {
        const el = this.$refs.messages;
        if (el) el.scrollTop = el.scrollHeight;
      });
    },
  },
};
</script>

<style scoped>
.messages {
  max-height: 55vh;
  overflow-y: auto;
  border: 1px solid rgba(0, 0, 0, 0.125);
  border-radius: 4px;
  padding: 1rem;
}
.msg {
  display: flex;
  margin-bottom: 0.75rem;
}
.msg.user {
  justify-content: flex-end;
}
.bubble {
  max-width: 85%;
  padding: 0.5rem 0.75rem;
  border-radius: 8px;
  background: rgba(127, 127, 127, 0.12);
  white-space: pre-wrap;
  word-break: break-word;
}
.msg.user .bubble {
  background: rgba(13, 110, 253, 0.18);
}
.tools details {
  margin-bottom: 0.25rem;
  font-size: 0.85rem;
}
.tools pre {
  background: rgba(0, 0, 0, 0.06);
  padding: 0.25rem;
  border-radius: 4px;
}
.cursor {
  animation: blink 1s step-start infinite;
}
@keyframes blink {
  50% {
    opacity: 0;
  }
}
.status-ok {
  color: var(--green, #198754);
  font-weight: 600;
}
.status-fail {
  color: var(--red, #dc3545);
  font-weight: 600;
}
.status-unknown {
  color: rgba(127, 127, 127);
}
.empty-hint {
  text-align: center;
  padding: 2rem 0;
}
</style>
