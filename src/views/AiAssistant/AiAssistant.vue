<template>
  <div class="ai-wrap">
    <!-- 临时诊断条（布局定位用，定位后移除） -->
    <div class="layout-debug">
      [layout-debug] viewport={{ dbg.vw }}x{{ dbg.vh }} dpr={{ dbg.dpr }} |
      body={{ dbg.bodyW }} | pageContainer={{ dbg.pcW }} | aiWrap={{
        dbg.wrapW
      }}
      | {{ dbg.matched }}
    </div>
    <!-- 顶部工具行：标题由 PageTitle 承担（appPageTitle.aiAssistant），右侧仅「设置」 -->
    <div class="top-row">
      <span></span>
      <b-button
        size="sm"
        variant="outline-secondary"
        @click="configOpen = !configOpen"
      >
        {{ configOpen ? '收起设置 ▲' : $t('aiAssistant.settings') + ' ▼' }}
      </b-button>
    </div>

    <!-- WebUI 会话过期提示 -->
    <div v-if="webuiSessionExpired" class="session-banner">
      <span
        >WebUI 会话已失效（可能是 BMC 重启导致）——请重新登录 BMC WebUI
        后继续使用 AI 助手</span
      >
      <b-button size="sm" variant="primary" @click="goLogin">{{
        $t('aiAssistant.relogin')
      }}</b-button>
    </div>

    <!-- 设置折叠区：连接 + 模型连接 -->
    <b-collapse v-model="configOpen" class="mb-3">
      <b-row>
        <b-col md="6">
          <b-card no-body class="h-100">
            <b-card-header>{{ $t('aiAssistant.connection') }}</b-card-header>
            <b-card-body>
              <label class="mb-1">{{ $t('aiAssistant.agentUrl') }}</label>
              <b-form-input
                v-model="agentUrl"
                placeholder="https://ob-harness.online/agent"
                class="mb-2"
                @change="saveConfig"
              />
              <div :class="healthClass">
                {{ healthText }}
                <b-button
                  size="sm"
                  variant="secondary"
                  class="ml-2"
                  :disabled="testing"
                  @click="testConnection"
                >
                  {{ $t('aiAssistant.testConnection') }}
                </b-button>
              </div>
            </b-card-body>
          </b-card>
        </b-col>
        <b-col md="6">
          <b-card no-body class="h-100">
            <b-card-header>{{
              $t('aiAssistant.modelConnection')
            }}</b-card-header>
            <b-card-body>
              <h6 class="provider-title">
                {{ $t('aiAssistant.glmTitle') }}
                <b-badge
                  :variant="providerStatus.zhipu ? 'success' : 'secondary'"
                >
                  {{
                    providerStatus.zhipu
                      ? $t('aiAssistant.activated')
                      : $t('aiAssistant.notActivated')
                  }}
                </b-badge>
              </h6>
              <b-input-group size="sm" class="mb-2">
                <b-form-input
                  v-model="zhipuKey"
                  type="password"
                  :placeholder="$t('aiAssistant.glmKeyPlaceholder')"
                />
                <b-input-group-append>
                  <b-button
                    variant="primary"
                    :disabled="!zhipuKey || activating"
                    @click="activateZhipu"
                  >
                    {{
                      activating
                        ? $t('aiAssistant.verifying')
                        : $t('aiAssistant.activate')
                    }}
                  </b-button>
                </b-input-group-append>
              </b-input-group>
              <div
                v-if="zhipuMsg"
                :class="zhipuMsgOk ? 'text-success small' : 'text-danger small'"
              >
                {{ zhipuMsg }}
              </div>

              <h6 class="provider-title mt-2">
                {{ $t('aiAssistant.copilotTitle') }}
                <b-badge
                  :variant="
                    providerStatus['github-copilot'] ? 'success' : 'secondary'
                  "
                >
                  {{
                    providerStatus['github-copilot']
                      ? $t('aiAssistant.activated')
                      : $t('aiAssistant.notActivated')
                  }}
                </b-badge>
              </h6>
              <div v-if="!providerStatus['github-copilot']">
                <b-button
                  size="sm"
                  variant="primary"
                  :disabled="copilotBusy"
                  @click="startCopilotAuth"
                >
                  {{
                    copilotBusy
                      ? $t('aiAssistant.copilotContacting')
                      : $t('aiAssistant.copilotStart')
                  }}
                </b-button>
                <div v-if="copilot.code" class="mt-2 small">
                  {{ $t('aiAssistant.copilotOpen') }}
                  <a :href="copilot.url" target="_blank" rel="noopener">{{
                    copilot.url
                  }}</a>
                  <br />
                  {{ $t('aiAssistant.copilotCode') }}
                  <code class="copilot-code">{{ copilot.code }}</code>
                </div>
              </div>
              <b-button
                v-else
                size="sm"
                variant="outline-danger"
                @click="logoutCopilot"
              >
                {{ $t('aiAssistant.copilotLogout') }}
              </b-button>
              <div v-if="copilot.error" class="text-danger small mt-1">
                {{ copilot.error }}
              </div>
            </b-card-body>
          </b-card>
        </b-col>
      </b-row>
    </b-collapse>

    <!-- 空闲态：居中 hero -->
    <div v-if="messages.length === 0" class="hero">
      <div class="hero-mark">⌬</div>
      <h2 class="hero-title">{{ $t('aiAssistant.heroTitle') }}</h2>
      <p class="hero-sub">{{ $t('aiAssistant.heroSub') }}</p>

      <div class="composer">
        <textarea
          v-model="inputText"
          class="composer-input"
          rows="3"
          :placeholder="$t('aiAssistant.inputPlaceholder')"
          :disabled="busy"
          @keydown.enter.exact.prevent="send"
        ></textarea>
        <div class="composer-bar">
          <b-form-select
            v-model="selectedProvider"
            :options="providerOptions"
            size="sm"
            class="sel"
          />
          <b-form-select
            v-model="selectedModel"
            :options="modelOptions"
            size="sm"
            class="sel"
          />
          <b-badge :variant="ready ? 'success' : 'secondary'" class="ml-auto">
            {{
              ready
                ? $t('aiAssistant.providersReady')
                : $t('aiAssistant.noProvider')
            }}
          </b-badge>
          <b-button
            variant="primary"
            size="sm"
            class="send-btn"
            :disabled="busy || !inputText"
            @click="send"
          >
            {{ busy ? $t('aiAssistant.thinking') : $t('aiAssistant.send') }}
          </b-button>
        </div>
      </div>
    </div>

    <!-- 对话态：消息流 + 底部输入条 -->
    <div v-else class="conversation">
      <div class="chat-column">
        <div ref="messages" class="messages">
          <div v-for="(msg, i) in messages" :key="i" :class="['msg', msg.role]">
            <div class="bubble">
              <div v-if="msg.tools && msg.tools.length" class="tools">
                <details v-for="(t, j) in msg.tools" :key="j">
                  <summary>
                    🛠 {{ t.tool }}
                    <span v-if="t.durationMs != null" class="text-secondary"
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
        </div>
      </div>

      <div class="composer docked">
        <textarea
          v-model="inputText"
          class="composer-input"
          rows="2"
          :placeholder="$t('aiAssistant.inputPlaceholder')"
          :disabled="busy"
          @keydown.enter.exact.prevent="send"
        ></textarea>
        <div class="composer-bar">
          <b-form-select
            v-model="selectedProvider"
            :options="providerOptions"
            size="sm"
            class="sel"
          />
          <b-form-select
            v-model="selectedModel"
            :options="modelOptions"
            size="sm"
            class="sel"
          />
          <b-button
            size="sm"
            variant="outline-secondary"
            class="ml-auto"
            :disabled="busy"
            @click="clearChat"
          >
            {{ $t('aiAssistant.clearChat') }}
          </b-button>
          <b-button
            variant="primary"
            size="sm"
            class="send-btn"
            :disabled="busy || !inputText"
            @click="send"
          >
            {{ busy ? $t('aiAssistant.thinking') : $t('aiAssistant.send') }}
          </b-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'AiAssistant',
  data() {
    return {
      agentUrl:
        localStorage.getItem('bmc-agent-url') ||
        `https://${location.hostname}:3000`,
      messages: [],
      inputText: '',
      busy: false,
      testing: false,
      healthText: this.$t('aiAssistant.statusUnknown'),
      healthClass: 'status-unknown',
      configOpen: false,
      zhipuKey: '',
      zhipuMsg: '',
      zhipuMsgOk: false,
      activating: false,
      providerStatus: { zhipu: false, 'github-copilot': false },
      copilot: { phase: 'idle', code: '', url: '', error: '' },
      copilotBusy: false,
      copilotPollTimer: null,
      catalog: { zhipu: [], 'github-copilot': [] },
      selectedProvider: 'zhipu',
      selectedModel: '',
      webuiSessionExpired: false,
    };
  },
  computed: {
    ready() {
      return Boolean(
        this.providerStatus.zhipu || this.providerStatus['github-copilot'],
      );
    },
    providerOptions() {
      return [
        { value: 'zhipu', text: this.$t('aiAssistant.glmTitle') },
        { value: 'github-copilot', text: this.$t('aiAssistant.copilotTitle') },
      ];
    },
    modelOptions() {
      return (this.catalog[this.selectedProvider] || []).map((m) => ({
        value: m,
        text: m,
      }));
    },
  },
  watch: {
    selectedProvider() {
      const list = this.catalog[this.selectedProvider] || [];
      this.selectedModel = list[0] || '';
    },
  },
  mounted() {
    this.loadProviderStatus();
    this.loadModels();
    this.$nextTick(() => {
      this.dbg.vw = window.innerWidth;
      this.dbg.vh = window.innerHeight;
      this.dbg.dpr = window.devicePixelRatio;
      this.dbg.bodyW = document.body.getBoundingClientRect().width;
      const pc = document.querySelector('.page-container');
      this.dbg.pcW = pc ? Math.round(pc.getBoundingClientRect().width) : -1;
      this.dbg.wrapW = this.$el
        ? Math.round(this.$el.getBoundingClientRect().width)
        : 0;
      const bps = [
        [1200, 'xl'],
        [992, 'lg'],
        [768, 'md'],
        [576, 'sm'],
        [0, 'xs'],
      ];
      this.dbg.matched = (bps.find(([w]) => this.dbg.vw >= w) || [0, '?'])[1];
    });
  },
  beforeDestroy() {
    if (this.copilotPollTimer) clearTimeout(this.copilotPollTimer);
  },
  methods: {
    saveConfig() {
      localStorage.setItem('bmc-agent-url', this.agentUrl);
    },
    authHeaders() {
      // bmcweb 会话 cookie（SESSION/XSRF）同源自动携带；后端本地校验 = WebUI 登录即 AI 权限
      return {};
    },
    goLogin() {
      window.location.hash = '#/login';
    },
    async loadModels() {
      this.saveConfig();
      try {
        const r = await fetch(`${this.agentUrl}/models`, {
          headers: this.authHeaders(),
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) return;
        this.catalog = await r.json();
        if (!this.selectedModel) {
          this.selectedModel =
            (this.catalog[this.selectedProvider] || [])[0] || '';
        }
      } catch {
        /* 服务未就绪时静默 */
      }
    },
    async loadProviderStatus() {
      this.saveConfig();
      try {
        const r = await fetch(`${this.agentUrl}/provider/status`, {
          headers: this.authHeaders(),
          signal: AbortSignal.timeout(8000),
        });
        if (r.status === 401) {
          this.webuiSessionExpired = true;
          return;
        }
        if (r.ok) {
          this.webuiSessionExpired = false;
          this.providerStatus = await r.json();
        }
      } catch {
        /* 连接未就绪时静默 */
      }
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
        this.loadProviderStatus();
        this.loadModels();
      } catch {
        this.healthText = this.$t('aiAssistant.statusFail');
        this.healthClass = 'status-fail';
      } finally {
        this.testing = false;
      }
    },
    async activateZhipu() {
      this.activating = true;
      this.zhipuMsg = '';
      try {
        const r = await fetch(`${this.agentUrl}/provider/zhipu`, {
          method: 'POST',
          headers: {
            ...this.authHeaders(),
            'content-type': 'application/json',
          },
          body: JSON.stringify({ apiKey: this.zhipuKey }),
          signal: AbortSignal.timeout(30000),
        });
        const j = await r.json();
        if (j.smoke?.ok) {
          this.zhipuMsg = this.$t('aiAssistant.glmActivated');
          this.zhipuMsgOk = true;
          this.zhipuKey = '';
        } else if (j.smoke?.httpStatus === 401) {
          this.zhipuMsg = this.$t('aiAssistant.glmKeyInvalid');
          this.zhipuMsgOk = false;
        } else {
          this.zhipuMsg = `${this.$t('aiAssistant.glmInjectedButUnverified')} ${j.smoke?.httpStatus ?? j.smoke?.error ?? ''}`;
          this.zhipuMsgOk = false;
        }
      } catch (e) {
        this.zhipuMsg = `${this.$t('aiAssistant.statusFail')} ${e.message}`;
        this.zhipuMsgOk = false;
      } finally {
        this.activating = false;
        await this.loadProviderStatus();
      }
    },
    async startCopilotAuth() {
      this.copilotBusy = true;
      this.copilot = { phase: 'idle', code: '', url: '', error: '' };
      try {
        const r = await fetch(`${this.agentUrl}/auth/copilot/start`, {
          method: 'POST',
          headers: this.authHeaders(),
          signal: AbortSignal.timeout(15000),
        });
        const j = await r.json();
        if (j.error === 'already-configured') {
          await this.loadProviderStatus();
          return;
        }
        this.pollCopilotState();
      } catch (e) {
        this.copilot = { phase: 'failed', code: '', url: '', error: e.message };
        this.copilotBusy = false;
      }
    },
    async pollCopilotState() {
      try {
        const r = await fetch(`${this.agentUrl}/auth/copilot/state`, {
          headers: this.authHeaders(),
          signal: AbortSignal.timeout(8000),
        });
        const st = await r.json();
        this.copilot.code = st.code || '';
        this.copilot.url = st.url || '';
        this.copilot.error = st.error || '';
        if (st.status === 'authorized') {
          this.copilot.phase = 'authorized';
          this.copilotBusy = false;
          await this.loadProviderStatus();
          return;
        }
        if (st.status === 'failed' || st.status === 'idle') {
          this.copilot.phase = st.status;
          this.copilotBusy = false;
          return;
        }
        this.copilotPollTimer = setTimeout(() => this.pollCopilotState(), 1500);
      } catch {
        this.copilotPollTimer = setTimeout(() => this.pollCopilotState(), 3000);
      }
    },
    async logoutCopilot() {
      await fetch(`${this.agentUrl}/auth/copilot/logout`, {
        method: 'POST',
        headers: this.authHeaders(),
      });
      await this.loadProviderStatus();
    },
    clearChat() {
      this.messages = [];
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
            ...this.authHeaders(),
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            message,
            provider: this.selectedProvider,
            model: this.selectedModel || undefined,
          }),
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
.session-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #ffd54f;
  color: #222;
  font-size: 0.88rem;
  padding: 0.5rem 0.9rem;
  border-radius: 8px;
  margin-bottom: 1rem;
}
.ai-wrap {
  width: 100% !important;
  max-width: 1100px !important;
  margin-left: auto !important;
  margin-right: auto !important;
}
.top-row {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 0.5rem;
}
.provider-title {
  font-size: 0.88rem;
  margin-bottom: 0.35rem;
}

/* hero（空闲态居中焦点） */
.hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 9vh 1rem 0;
}
.hero-mark {
  font-size: 2.4rem;
  opacity: 0.75;
}
.hero-title {
  font-weight: 600;
  margin: 0.5rem 0 0.25rem;
}
.hero-sub {
  opacity: 0.65;
  margin-bottom: 2rem;
}

/* composer（两态共用的大输入框） */
.composer {
  width: 100%;
  max-width: 780px;
  margin: 0 auto;
  border: 1px solid rgba(127, 127, 127, 0.35);
  border-radius: 14px;
  padding: 0.7rem 0.8rem 0.6rem;
  background: rgba(127, 127, 127, 0.06);
  box-shadow: 0 2px 14px rgba(0, 0, 0, 0.07);
}
.composer:focus-within {
  border-color: rgba(13, 110, 253, 0.6);
}
.composer-input {
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  resize: none;
  color: inherit;
  font: inherit;
  line-height: 1.5;
}
.composer-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.5rem;
}
.sel {
  max-width: 210px;
}
.send-btn {
  min-width: 64px;
}
.composer.docked {
  position: sticky;
  bottom: 0.75rem;
  margin-top: 0.75rem;
  background: rgba(127, 127, 127, 0.1);
  backdrop-filter: blur(6px);
}

/* 对话态 */
.conversation {
  display: flex;
  flex-direction: column;
}
.chat-column {
  width: 100%;
  max-width: 860px;
  margin: 0 auto;
}
.messages {
  overflow-y: auto;
  padding: 0.5rem 0.25rem 0.75rem;
  scrollbar-width: thin;
}
.msg {
  display: flex;
  margin-bottom: 0.9rem;
}
.msg.user {
  justify-content: flex-end;
}
.bubble {
  max-width: 82%;
  padding: 0.6rem 0.85rem;
  border-radius: 12px;
  background: rgba(127, 127, 127, 0.12);
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.5;
}
.msg.user .bubble {
  background: rgba(13, 110, 253, 0.18);
}
.msg.assistant .bubble {
  border-left: 3px solid rgba(13, 110, 253, 0.55);
}
.tools details {
  margin-bottom: 0.3rem;
  font-size: 0.8rem;
}
.tools summary {
  cursor: pointer;
  opacity: 0.85;
}
.tools pre {
  background: rgba(0, 0, 0, 0.08);
  padding: 0.3rem;
  border-radius: 4px;
  font-size: 0.76rem;
  white-space: pre-wrap;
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
  opacity: 0.65;
}
.copilot-code {
  font-size: 1.05rem;
  letter-spacing: 2px;
  padding: 0.1rem 0.45rem;
  background: rgba(0, 0, 0, 0.08);
  border-radius: 4px;
}
</style>
