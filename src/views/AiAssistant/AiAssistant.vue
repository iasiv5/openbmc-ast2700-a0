<template>
  <div class="ai-console">
    <!-- 顶部紧凑工作栏：左为当前模型状态，右为统一工作区操作 -->
    <header class="ai-topbar">
      <button
        type="button"
        class="status-pill"
        :title="$t('aiAssistant.providersBtn')"
        @click="openDrawer"
      >
        <span
          class="status-dot"
          :class="hasConfiguredProvider ? 'is-ready' : 'is-idle'"
        ></span>
        <span class="status-pill-label">{{ activeSummary }}</span>
        <icon-chevron-right class="status-pill-chevron" />
      </button>

      <div class="topbar-actions">
        <button
          v-if="messages.length > 0"
          type="button"
          class="topbar-btn"
          :disabled="busy"
          @click="startNewChat"
        >
          <icon-reset class="btn-icon" />
          <span>{{ $t('aiAssistant.newChat') }}</span>
        </button>
        <button type="button" class="topbar-btn" @click="openHistory">
          <icon-chat class="btn-icon" />
          <span>{{ $t('aiAssistant.historyBtn') }}</span>
          <span class="count-chip">{{ sessions.length }}</span>
        </button>
        <button type="button" class="topbar-btn" @click="openDrawer">
          <icon-settings class="btn-icon" />
          <span>{{ $t('aiAssistant.providersBtn') }}</span>
          <span class="count-chip"
            >{{ configuredCount }}/{{ providers.length || 12 }}</span
          >
        </button>
      </div>
    </header>

    <!-- 右侧滑出抽屉：浏览器本地历史会话（与模型配置抽屉统一从右侧滑出、互斥展开） -->
    <b-sidebar
      v-model="historyOpen"
      right
      shadow
      backdrop
      width="340px"
      bg-variant="white"
      text-variant="dark"
      :title="$t('aiAssistant.historyDrawerTitle')"
      sidebar-class="ai-history-drawer"
    >
      <div class="history-drawer-body">
        <div class="quota-box" :class="{ 'is-warn': isNearQuota }">
          <div class="quota-row">
            <span>{{ $t('aiAssistant.historyStorageNote') }}</span>
            <span class="quota-num"
              >{{ sessions.length }} / {{ maxSessions }}</span
            >
          </div>
          <div class="quota-track">
            <div
              class="quota-fill"
              :style="{ width: quotaPercent + '%' }"
            ></div>
          </div>
          <div v-if="isNearQuota" class="quota-warn-text">
            {{ $t('aiAssistant.historyQuotaWarn') }}
          </div>
        </div>

        <div class="history-actions">
          <button
            type="button"
            class="new-chat-btn"
            :disabled="busy"
            @click="startNewChatFromDrawer"
          >
            <icon-add class="btn-icon" />
            <span>{{ $t('aiAssistant.newChat') }}</span>
          </button>

          <div v-if="sessions.length > 0" class="history-util-row">
            <button type="button" class="util-link" @click="exportAllSessions">
              <icon-download class="btn-icon" />
              <span>{{ $t('aiAssistant.historyExportAll') }}</span>
            </button>

            <button
              v-if="!confirmClearAll"
              type="button"
              class="util-link is-danger"
              :disabled="busy"
              @click="confirmClearAll = true"
            >
              <icon-trash class="btn-icon" />
              <span>{{ $t('aiAssistant.historyClearAll') }}</span>
            </button>
            <div v-else class="clear-confirm-group">
              <button
                type="button"
                class="confirm-pill is-danger"
                :disabled="busy"
                @click="clearAllSessions"
              >
                {{ $t('aiAssistant.historyClearConfirm') }}
              </button>
              <button
                type="button"
                class="confirm-pill"
                @click="confirmClearAll = false"
              >
                {{ $t('aiAssistant.historyCancel') }}
              </button>
            </div>
          </div>
        </div>

        <div v-if="sessions.length === 0" class="history-empty">
          {{ $t('aiAssistant.historyEmpty') }}
        </div>

        <div v-else class="history-list">
          <div
            v-for="s in sessions"
            :key="s.id"
            class="history-item"
            :class="{ 'is-active': s.id === activeSessionId }"
          >
            <button
              type="button"
              class="history-item-main"
              :disabled="busy"
              @click="selectSession(s)"
            >
              <div class="history-item-title">{{ s.title }}</div>
              <div class="history-item-meta">
                <span>{{ formatShortTime(s.updatedAt) }}</span>
                <span>·</span>
                <span
                  >{{ s.messages.length }}
                  {{ $t('aiAssistant.historyMsgCount') }}</span
                >
              </div>
            </button>
            <div class="history-item-actions">
              <button
                type="button"
                class="mini-icon-btn"
                :title="$t('aiAssistant.historyExportMd')"
                :aria-label="$t('aiAssistant.historyExportMd')"
                @click="exportSingleSession(s)"
              >
                <icon-download />
              </button>
              <button
                type="button"
                class="mini-icon-btn is-danger"
                :disabled="busy"
                :title="$t('aiAssistant.historyDelete')"
                :aria-label="$t('aiAssistant.historyDelete')"
                @click="removeSession(s)"
              >
                <icon-trash />
              </button>
            </div>
          </div>
        </div>
      </div>
    </b-sidebar>

    <!-- WebUI 会话过期横幅（按钮在左端，避开右侧 toast 堆栈） -->
    <div v-if="webuiSessionExpired" class="session-banner" role="alert">
      <b-button
        size="sm"
        variant="primary"
        class="flex-shrink-0 page-btn"
        @click="goLogin"
      >
        {{ $t('aiAssistant.relogin') }}
      </b-button>
      <icon-warning class="banner-icon flex-shrink-0" />
      <span>{{ $t('aiAssistant.sessionExpired') }}</span>
    </div>

    <!-- 右侧滑出抽屉：10 官方 + 2 自定义 Provider 配置 -->
    <b-sidebar
      v-model="drawerOpen"
      right
      shadow
      backdrop
      width="440px"
      bg-variant="white"
      text-variant="dark"
      :title="$t('aiAssistant.drawerTitle')"
      sidebar-class="ai-provider-drawer"
    >
      <div class="drawer-body">
        <!-- 官方内置分组 -->
        <section class="provider-group">
          <div class="group-header">
            <span>{{ $t('aiAssistant.officialGroup') }}</span>
            <span class="group-count">{{ officialProviders.length }}</span>
          </div>
          <div class="provider-list">
            <div
              v-for="p in officialProviders"
              :key="p.id"
              class="provider-item"
              :class="{ 'is-expanded': editingId === p.id }"
            >
              <button type="button" class="provider-row" @click="toggleEdit(p)">
                <span
                  class="status-dot"
                  :class="p.configured ? 'is-ready' : 'is-idle'"
                ></span>
                <span class="provider-name">{{ p.name }}</span>
                <span
                  class="provider-state"
                  :class="p.configured ? 'is-ready' : 'is-idle'"
                >
                  {{
                    p.configured
                      ? $t('aiAssistant.configured')
                      : $t('aiAssistant.notConfigured')
                  }}
                </span>
                <icon-chevron-right
                  class="row-chevron"
                  :class="{ 'is-rotated': editingId === p.id }"
                />
              </button>

              <div v-if="editingId === p.id" class="provider-form">
                <label class="field-label" :for="`key-${p.id}`">
                  {{ $t('aiAssistant.apiKeyLabel') }}
                </label>
                <div class="secret-input-wrap">
                  <b-form-input
                    :id="`key-${p.id}`"
                    v-model="form.apiKey"
                    size="sm"
                    :type="form.showKey ? 'text' : 'password'"
                    :placeholder="$t('aiAssistant.apiKeyPlaceholder')"
                    autocomplete="off"
                  />
                  <button
                    type="button"
                    class="eye-btn"
                    :aria-label="form.showKey ? 'Hide key' : 'Show key'"
                    @click="form.showKey = !form.showKey"
                  >
                    <icon-view-off v-if="form.showKey" />
                    <icon-view v-else />
                  </button>
                </div>

                <div class="form-actions">
                  <b-button
                    size="sm"
                    variant="primary"
                    class="page-btn"
                    :disabled="!form.apiKey.trim() || saving"
                    @click="saveProvider(p)"
                  >
                    {{
                      saving
                        ? $t('aiAssistant.saving')
                        : $t('aiAssistant.saveAndVerify')
                    }}
                  </b-button>
                  <b-button
                    v-if="p.configured"
                    size="sm"
                    variant="outline-danger"
                    class="icon-action-btn"
                    :disabled="saving"
                    @click="deleteProvider(p)"
                  >
                    <icon-trash class="btn-icon" />
                    <span>{{ $t('aiAssistant.clearProvider') }}</span>
                  </b-button>
                </div>

                <div
                  v-if="formFeedback.text"
                  class="form-feedback"
                  :class="formFeedback.ok ? 'is-ok' : 'is-err'"
                >
                  <icon-check v-if="formFeedback.ok" class="feedback-icon" />
                  <icon-close v-else class="feedback-icon" />
                  <span>{{ formFeedback.text }}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 自定义兼容分组 -->
        <section class="provider-group">
          <div class="group-header">
            <span>{{ $t('aiAssistant.customGroup') }}</span>
            <span class="group-count">{{ customProviders.length }}</span>
          </div>
          <div class="provider-list">
            <div
              v-for="p in customProviders"
              :key="p.id"
              class="provider-item"
              :class="{ 'is-expanded': editingId === p.id }"
            >
              <button type="button" class="provider-row" @click="toggleEdit(p)">
                <span
                  class="status-dot"
                  :class="p.configured ? 'is-ready' : 'is-idle'"
                ></span>
                <span class="provider-name">{{ p.name }}</span>
                <span
                  class="provider-state"
                  :class="p.configured ? 'is-ready' : 'is-idle'"
                >
                  {{
                    p.configured
                      ? $t('aiAssistant.configured')
                      : $t('aiAssistant.notConfigured')
                  }}
                </span>
                <icon-chevron-right
                  class="row-chevron"
                  :class="{ 'is-rotated': editingId === p.id }"
                />
              </button>

              <div v-if="editingId === p.id" class="provider-form">
                <label class="field-label" :for="`url-${p.id}`">
                  {{ $t('aiAssistant.baseUrlLabel') }}
                </label>
                <b-form-input
                  :id="`url-${p.id}`"
                  v-model="form.baseUrl"
                  size="sm"
                  class="mb-2"
                  :placeholder="$t('aiAssistant.baseUrlPlaceholder')"
                  autocomplete="off"
                />

                <label class="field-label" :for="`model-${p.id}`">
                  {{ $t('aiAssistant.modelIdLabel') }}
                </label>
                <b-form-input
                  :id="`model-${p.id}`"
                  v-model="form.model"
                  size="sm"
                  class="mb-2"
                  :placeholder="$t('aiAssistant.modelIdPlaceholder')"
                  autocomplete="off"
                />

                <label class="field-label" :for="`key-${p.id}`">
                  {{ $t('aiAssistant.apiKeyOptionalLabel') }}
                </label>
                <div class="secret-input-wrap">
                  <b-form-input
                    :id="`key-${p.id}`"
                    v-model="form.apiKey"
                    size="sm"
                    :type="form.showKey ? 'text' : 'password'"
                    :placeholder="
                      p.authSource === 'stored credential'
                        ? $t('aiAssistant.apiKeyKeepPlaceholder')
                        : $t('aiAssistant.apiKeyPlaceholder')
                    "
                    autocomplete="off"
                    @input="form.keyTouched = true"
                  />
                  <button
                    type="button"
                    class="eye-btn"
                    :aria-label="form.showKey ? 'Hide key' : 'Show key'"
                    @click="form.showKey = !form.showKey"
                  >
                    <icon-view-off v-if="form.showKey" />
                    <icon-view v-else />
                  </button>
                </div>

                <div class="form-actions">
                  <b-button
                    size="sm"
                    variant="primary"
                    class="page-btn"
                    :disabled="
                      !form.baseUrl.trim() || !form.model.trim() || saving
                    "
                    @click="saveProvider(p)"
                  >
                    {{
                      saving
                        ? $t('aiAssistant.saving')
                        : $t('aiAssistant.saveAndVerify')
                    }}
                  </b-button>
                  <b-button
                    v-if="p.authSource === 'stored credential'"
                    size="sm"
                    variant="outline-secondary"
                    class="page-btn"
                    :disabled="saving"
                    @click="clearCustomKeyOnly(p)"
                  >
                    {{ $t('aiAssistant.clearKeyOnly') }}
                  </b-button>
                  <b-button
                    v-if="p.configured"
                    size="sm"
                    variant="outline-danger"
                    class="icon-action-btn"
                    :disabled="saving"
                    @click="deleteProvider(p)"
                  >
                    <icon-trash class="btn-icon" />
                    <span>{{ $t('aiAssistant.clearProvider') }}</span>
                  </b-button>
                </div>

                <div
                  v-if="formFeedback.text"
                  class="form-feedback"
                  :class="formFeedback.ok ? 'is-ok' : 'is-err'"
                >
                  <icon-check v-if="formFeedback.ok" class="feedback-icon" />
                  <icon-close v-else class="feedback-icon" />
                  <span>{{ formFeedback.text }}</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </b-sidebar>

    <!-- 空状态：引导式诊断台 -->
    <div v-if="messages.length === 0" class="ai-empty">
      <div class="empty-inner">
        <h2 class="empty-title">{{ $t('aiAssistant.heroTitle') }}</h2>
        <p class="empty-sub">{{ $t('aiAssistant.heroSub') }}</p>

        <div
          v-if="!loadingProviders && !hasConfiguredProvider"
          class="setup-callout"
        >
          <span>{{ $t('aiAssistant.noProviderBanner') }}</span>
          <b-button
            size="sm"
            variant="primary"
            class="page-btn"
            @click="openDrawer"
          >
            {{ $t('aiAssistant.openConfig') }}
          </b-button>
        </div>

        <div class="composer">
          <textarea
            v-model="inputText"
            class="composer-input"
            rows="3"
            :placeholder="$t('aiAssistant.inputPlaceholder')"
            :disabled="busy || webuiSessionExpired"
            @keydown.enter.exact.prevent="send"
          ></textarea>
          <div class="composer-bar">
            <b-form-select
              v-model="selectedProvider"
              :options="providerSelectOptions"
              size="sm"
              class="sel-provider"
              :disabled="busy || providerSelectOptions.length === 0"
            />
            <b-form-select
              v-model="selectedModel"
              :options="modelSelectOptions"
              size="sm"
              class="sel-model"
              :disabled="busy || modelSelectOptions.length === 0"
            />
            <b-button
              variant="primary"
              size="sm"
              class="send-btn ml-auto"
              :disabled="
                busy ||
                !inputText.trim() ||
                webuiSessionExpired ||
                !selectedProvider
              "
              @click="send"
            >
              <icon-send class="btn-icon" />
              <span>{{
                busy ? $t('aiAssistant.thinking') : $t('aiAssistant.send')
              }}</span>
            </b-button>
          </div>
        </div>

        <div class="quick-grid">
          <button
            v-for="item in quickPrompts"
            :key="item.key"
            type="button"
            class="quick-item"
            :disabled="busy || webuiSessionExpired"
            @click="applyQuickPrompt(item.text)"
          >
            <div class="quick-title">{{ item.title }}</div>
            <div class="quick-desc">{{ item.text }}</div>
          </button>
        </div>
      </div>
    </div>

    <!-- 对话态：清晰消息流 + 底部粘性输入条 -->
    <div v-else class="ai-conversation">
      <div ref="messages" class="messages">
        <div class="messages-column">
          <div v-for="(msg, i) in messages" :key="i" :class="['msg', msg.role]">
            <div v-if="msg.role === 'user'" class="user-capsule">
              {{ msg.text }}
            </div>

            <div v-else class="assistant-block">
              <div v-if="msg.tools && msg.tools.length" class="tools-stack">
                <details
                  v-for="(t, j) in msg.tools"
                  :key="j"
                  class="tool-card"
                  :class="{
                    'is-error': t.isError,
                    'is-running': t.durationMs == null,
                  }"
                >
                  <summary class="tool-summary">
                    <span
                      v-if="t.durationMs == null"
                      class="tool-pulse"
                      :title="$t('aiAssistant.toolRunning')"
                    ></span>
                    <icon-close
                      v-else-if="t.isError"
                      class="tool-state-icon is-err"
                    />
                    <icon-check v-else class="tool-state-icon is-ok" />
                    <icon-terminal class="tool-kind-icon" />
                    <code class="tool-name">{{ t.tool }}</code>
                    <span v-if="t.summary" class="tool-arg-preview">{{
                      t.summary
                    }}</span>
                    <span v-if="t.durationMs != null" class="tool-duration"
                      >{{ t.durationMs }}ms</span
                    >
                    <span v-else class="tool-duration">{{
                      $t('aiAssistant.toolRunning')
                    }}</span>
                  </summary>
                  <pre class="tool-args">{{
                    JSON.stringify(t.args, null, 2)
                  }}</pre>
                </details>
              </div>

              <!-- eslint-disable vue/no-v-html -->
              <div
                class="assistant-prose"
                v-html="formatAssistantMessage(msg.text)"
              ></div>
              <!-- eslint-enable vue/no-v-html -->
              <span v-if="msg.streaming" class="stream-cursor"></span>
            </div>
          </div>
        </div>
      </div>

      <div class="composer-dock-wrap">
        <div class="composer docked">
          <textarea
            v-model="inputText"
            class="composer-input"
            rows="2"
            :placeholder="$t('aiAssistant.inputPlaceholder')"
            :disabled="busy || webuiSessionExpired"
            @keydown.enter.exact.prevent="send"
          ></textarea>
          <div class="composer-bar">
            <b-form-select
              v-model="selectedProvider"
              :options="providerSelectOptions"
              size="sm"
              class="sel-provider"
              :disabled="busy || providerSelectOptions.length === 0"
            />
            <b-form-select
              v-model="selectedModel"
              :options="modelSelectOptions"
              size="sm"
              class="sel-model"
              :disabled="busy || modelSelectOptions.length === 0"
            />
            <b-button
              variant="primary"
              size="sm"
              class="send-btn ml-auto"
              :disabled="
                busy ||
                !inputText.trim() ||
                webuiSessionExpired ||
                !selectedProvider
              "
              @click="send"
            >
              <icon-send class="btn-icon" />
              <span>{{
                busy ? $t('aiAssistant.thinking') : $t('aiAssistant.send')
              }}</span>
            </b-button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { BSidebar } from 'bootstrap-vue';
import IconSettings from '@carbon/icons-vue/es/settings/16';
import IconSend from '@carbon/icons-vue/es/send/16';
import IconTerminal from '@carbon/icons-vue/es/terminal/16';
import IconCheck from '@carbon/icons-vue/es/checkmark--filled/16';
import IconClose from '@carbon/icons-vue/es/close--filled/16';
import IconReset from '@carbon/icons-vue/es/reset/16';
import IconView from '@carbon/icons-vue/es/view/16';
import IconViewOff from '@carbon/icons-vue/es/view--off/16';
import IconWarning from '@carbon/icons-vue/es/warning--filled/16';
import IconTrash from '@carbon/icons-vue/es/trash-can/16';
import IconChevronRight from '@carbon/icons-vue/es/chevron--right/16';
import IconChat from '@carbon/icons-vue/es/chat/16';
import IconDownload from '@carbon/icons-vue/es/download/16';
import IconAdd from '@carbon/icons-vue/es/add/16';
import { formatAssistantMessage, summarizeToolArgs } from './formatMessage';
import {
  MAX_SESSIONS,
  WARN_THRESHOLD,
  buildChatHistoryPayload,
  createSession,
  exportAllSessionsJson,
  formatSessionAsMarkdown,
  loadSessionsState,
  saveSessionsState,
} from './sessionStore';

export default {
  name: 'AiAssistant',
  components: {
    BSidebar,
    IconSettings,
    IconSend,
    IconTerminal,
    IconCheck,
    IconClose,
    IconReset,
    IconView,
    IconViewOff,
    IconWarning,
    IconTrash,
    IconChevronRight,
    IconChat,
    IconDownload,
    IconAdd,
  },
  data() {
    return {
      agentUrl: '/agent',
      providers: [],
      defaultProvider: 'zai-coding-cn',
      defaultModel: '',
      loadingProviders: true,
      selectedProvider: '',
      selectedModel: '',
      drawerOpen: false,
      historyOpen: false,
      confirmClearAll: false,
      sessions: [],
      activeSessionId: null,
      maxSessions: MAX_SESSIONS,
      editingId: '',
      form: {
        apiKey: '',
        baseUrl: '',
        model: '',
        showKey: false,
        keyTouched: false,
      },
      saving: false,
      formFeedback: { ok: false, text: '' },
      messages: [],
      inputText: '',
      busy: false,
      webuiSessionExpired: false,
    };
  },
  computed: {
    officialProviders() {
      return this.providers.filter((p) => p.kind === 'official');
    },
    customProviders() {
      return this.providers.filter((p) => p.kind === 'custom');
    },
    configuredProviders() {
      return this.providers.filter((p) => p.configured);
    },
    configuredCount() {
      return this.configuredProviders.length;
    },
    isNearQuota() {
      return this.sessions.length >= WARN_THRESHOLD;
    },
    quotaPercent() {
      return Math.min(
        100,
        Math.round((this.sessions.length / this.maxSessions) * 100),
      );
    },
    hasConfiguredProvider() {
      return this.configuredCount > 0;
    },
    activeProviderObj() {
      return this.providers.find((p) => p.id === this.selectedProvider) || null;
    },
    activeSummary() {
      if (!this.hasConfiguredProvider || !this.activeProviderObj) {
        return this.$t('aiAssistant.noProviderShort');
      }
      const model = this.selectedModel || this.activeProviderObj.defaultModel;
      return model
        ? `${this.activeProviderObj.name} · ${model}`
        : this.activeProviderObj.name;
    },
    providerSelectOptions() {
      const source = this.hasConfiguredProvider
        ? this.configuredProviders
        : this.providers;
      return source.map((p) => ({
        value: p.id,
        text: p.configured
          ? p.name
          : `${p.name} (${this.$t('aiAssistant.notConfigured')})`,
      }));
    },
    modelSelectOptions() {
      const p = this.activeProviderObj;
      if (!p || !Array.isArray(p.models)) return [];
      return p.models.map((m) => ({ value: m, text: m }));
    },
    quickPrompts() {
      return [
        {
          key: 'q1',
          title: this.$t('aiAssistant.quickPrompt1Title'),
          text: this.$t('aiAssistant.quickPrompt1Text'),
        },
        {
          key: 'q2',
          title: this.$t('aiAssistant.quickPrompt2Title'),
          text: this.$t('aiAssistant.quickPrompt2Text'),
        },
        {
          key: 'q3',
          title: this.$t('aiAssistant.quickPrompt3Title'),
          text: this.$t('aiAssistant.quickPrompt3Text'),
        },
        {
          key: 'q4',
          title: this.$t('aiAssistant.quickPrompt4Title'),
          text: this.$t('aiAssistant.quickPrompt4Text'),
        },
      ];
    },
  },
  watch: {
    selectedProvider() {
      const p = this.activeProviderObj;
      if (!p) {
        this.selectedModel = '';
        return;
      }
      if (p.models.includes(this.selectedModel)) return;
      this.selectedModel = p.defaultModel || p.models[0] || '';
    },
  },
  mounted() {
    try {
      localStorage.removeItem('bmc-agent-url');
    } catch {
      /* ignore restricted storage */
    }
    this.restoreLocalSessions();
    this.loadProviders();
  },
  methods: {
    formatAssistantMessage,
    goLogin() {
      window.location.hash = '#/login';
    },
    openHistory() {
      this.drawerOpen = false;
      this.confirmClearAll = false;
      this.historyOpen = true;
    },
    restoreLocalSessions() {
      const state = loadSessionsState();
      this.sessions = state.sessions;
      this.activeSessionId = state.activeId;
      const active = this.sessions.find((s) => s.id === this.activeSessionId);
      this.messages = active ? active.messages.map((m) => ({ ...m })) : [];
    },
    persistSessions() {
      const res = saveSessionsState({
        activeId: this.activeSessionId,
        sessions: this.sessions,
      });
      if (res.ok && Array.isArray(res.sessions)) {
        this.sessions = res.sessions;
        this.activeSessionId = res.activeId;
      }
    },
    startNewChat() {
      if (this.busy) return;
      this.activeSessionId = null;
      this.messages = [];
      this.persistSessions();
    },
    startNewChatFromDrawer() {
      this.startNewChat();
      this.historyOpen = false;
    },
    selectSession(session) {
      if (this.busy || !session) return;
      this.activeSessionId = session.id;
      this.messages = session.messages.map((m) => ({ ...m }));
      this.persistSessions();
      this.historyOpen = false;
      this.scrollBottom();
    },
    removeSession(session) {
      if (this.busy || !session) return;
      this.sessions = this.sessions.filter((s) => s.id !== session.id);
      if (this.activeSessionId === session.id) {
        const next = this.sessions[0] || null;
        this.activeSessionId = next ? next.id : null;
        this.messages = next ? next.messages.map((m) => ({ ...m })) : [];
      }
      this.persistSessions();
    },
    clearAllSessions() {
      if (this.busy) return;
      this.sessions = [];
      this.activeSessionId = null;
      this.messages = [];
      this.confirmClearAll = false;
      this.persistSessions();
    },
    triggerDownload(filename, content, mimeType) {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },
    exportSingleSession(session) {
      const safeName = (session.title || 'session')
        .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]+/g, '_')
        .slice(0, 32);
      this.triggerDownload(
        `bmc-ai-${safeName}.md`,
        formatSessionAsMarkdown(session),
        'text/markdown;charset=utf-8',
      );
    },
    exportAllSessions() {
      const stamp = new Date().toISOString().slice(0, 10);
      this.triggerDownload(
        `bmc-ai-sessions-${stamp}.json`,
        exportAllSessionsJson(this.sessions),
        'application/json;charset=utf-8',
      );
    },
    formatShortTime(ts) {
      if (!ts) return '';
      const d = new Date(ts);
      const pad = (n) => String(n).padStart(2, '0');
      return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    },
    openDrawer() {
      this.historyOpen = false;
      this.drawerOpen = true;
      if (!this.editingId && this.providers.length > 0) {
        const target =
          this.activeProviderObj ||
          this.providers.find((p) => p.id === this.defaultProvider) ||
          this.providers[0];
        if (target) this.selectForEdit(target);
      }
    },
    /** 统一 /agent/* 请求封装，全局拦截 401 触发会话过期横幅 */
    async apiFetch(path, options = {}) {
      const r = await fetch(`${this.agentUrl}${path}`, options);
      if (r.status === 401) {
        this.webuiSessionExpired = true;
      } else if (r.ok) {
        this.webuiSessionExpired = false;
      }
      return r;
    },
    async loadProviders() {
      this.loadingProviders = true;
      try {
        const r = await this.apiFetch('/providers', {
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) return;
        const data = await r.json();
        this.defaultProvider = data.defaultProvider || 'zai-coding-cn';
        this.defaultModel = data.defaultModel || '';
        this.providers = Array.isArray(data.providers) ? data.providers : [];
        this.syncSelectedProvider();
      } catch {
        /* Agent 服务未就绪时保持空状态 */
      } finally {
        this.loadingProviders = false;
      }
    },
    syncSelectedProvider() {
      const current = this.providers.find(
        (p) => p.id === this.selectedProvider,
      );
      if (current && (current.configured || !this.hasConfiguredProvider)) {
        if (!current.models.includes(this.selectedModel)) {
          this.selectedModel = current.defaultModel || current.models[0] || '';
        }
        return;
      }
      const preferred =
        this.configuredProviders.find((p) => p.id === this.defaultProvider) ||
        this.configuredProviders[0] ||
        this.providers.find((p) => p.id === this.defaultProvider) ||
        this.providers[0];
      if (preferred) {
        this.selectedProvider = preferred.id;
        this.selectedModel =
          preferred.defaultModel || preferred.models[0] || '';
      }
    },
    toggleEdit(provider) {
      if (this.editingId === provider.id) {
        this.editingId = '';
        this.formFeedback = { ok: false, text: '' };
        return;
      }
      this.selectForEdit(provider);
    },
    selectForEdit(provider) {
      this.editingId = provider.id;
      this.formFeedback = { ok: false, text: '' };
      this.form = {
        apiKey: '',
        baseUrl: provider.baseUrl || '',
        model: provider.defaultModel || '',
        showKey: false,
        keyTouched: false,
      };
    },
    async saveProvider(provider) {
      this.saving = true;
      this.formFeedback = { ok: false, text: '' };
      try {
        const payload =
          provider.kind === 'custom'
            ? {
                baseUrl: this.form.baseUrl.trim(),
                model: this.form.model.trim(),
                ...(this.form.keyTouched
                  ? { apiKey: this.form.apiKey.trim() }
                  : {}),
              }
            : { apiKey: this.form.apiKey.trim() };

        const r = await this.apiFetch(
          `/providers/${encodeURIComponent(provider.id)}`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(30000),
          },
        );
        const j = await r.json().catch(() => ({}));
        if (!r.ok) {
          this.formFeedback = {
            ok: false,
            text: `${this.$t('aiAssistant.requestFailed')} ${j.error || `HTTP ${r.status}`}`,
          };
          return;
        }

        this.form.apiKey = '';
        this.form.keyTouched = false;
        if (j.smoke?.ok) {
          this.formFeedback = {
            ok: true,
            text: this.$t('aiAssistant.savedVerified'),
          };
        } else {
          this.formFeedback = {
            ok: false,
            text: `${this.$t('aiAssistant.savedUnverified')} ${j.smoke?.error || 'unknown error'}`,
          };
        }
        await this.loadProviders();
        this.selectedProvider = provider.id;
      } catch (e) {
        this.formFeedback = {
          ok: false,
          text: `${this.$t('aiAssistant.requestFailed')} ${e.message}`,
        };
      } finally {
        this.saving = false;
      }
    },
    async clearCustomKeyOnly(provider) {
      this.saving = true;
      this.formFeedback = { ok: false, text: '' };
      try {
        const r = await this.apiFetch(
          `/providers/${encodeURIComponent(provider.id)}`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              baseUrl: this.form.baseUrl.trim() || provider.baseUrl,
              model: this.form.model.trim() || provider.defaultModel,
              apiKey: '',
              verify: false,
            }),
            signal: AbortSignal.timeout(15000),
          },
        );
        if (r.ok) {
          this.form.apiKey = '';
          this.form.keyTouched = false;
          this.formFeedback = {
            ok: true,
            text: this.$t('aiAssistant.cleared'),
          };
          await this.loadProviders();
        }
      } catch (e) {
        this.formFeedback = {
          ok: false,
          text: `${this.$t('aiAssistant.requestFailed')} ${e.message}`,
        };
      } finally {
        this.saving = false;
      }
    },
    async deleteProvider(provider) {
      this.saving = true;
      this.formFeedback = { ok: false, text: '' };
      try {
        const r = await this.apiFetch(
          `/providers/${encodeURIComponent(provider.id)}`,
          {
            method: 'DELETE',
            signal: AbortSignal.timeout(15000),
          },
        );
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          this.formFeedback = {
            ok: false,
            text: `${this.$t('aiAssistant.requestFailed')} ${j.error || `HTTP ${r.status}`}`,
          };
          return;
        }
        this.form.apiKey = '';
        this.form.keyTouched = false;
        if (provider.kind === 'custom') {
          this.form.baseUrl = '';
          this.form.model = '';
        }
        this.formFeedback = { ok: true, text: this.$t('aiAssistant.cleared') };
        await this.loadProviders();
      } catch (e) {
        this.formFeedback = {
          ok: false,
          text: `${this.$t('aiAssistant.requestFailed')} ${e.message}`,
        };
      } finally {
        this.saving = false;
      }
    },
    applyQuickPrompt(text) {
      this.inputText = text;
      if (this.hasConfiguredProvider) {
        this.send();
      } else {
        this.openDrawer();
      }
    },
    async send() {
      const message = this.inputText.trim();
      if (!message || this.busy || this.webuiSessionExpired) return;
      if (!this.hasConfiguredProvider) {
        this.openDrawer();
        return;
      }

      const history = buildChatHistoryPayload(this.messages);

      let currentSession = this.sessions.find(
        (s) => s.id === this.activeSessionId,
      );
      if (!currentSession) {
        currentSession = createSession(
          message,
          this.selectedProvider,
          this.selectedModel,
        );
        this.sessions = [currentSession, ...this.sessions];
        this.activeSessionId = currentSession.id;
      }

      this.inputText = '';
      this.busy = true;
      this.messages.push({ role: 'user', text: message });
      const assistant = {
        role: 'assistant',
        text: '',
        tools: [],
        streaming: true,
        isError: false,
      };
      this.messages.push(assistant);
      currentSession.messages = this.messages;
      currentSession.updatedAt = Date.now();
      currentSession.provider = this.selectedProvider;
      currentSession.model = this.selectedModel;
      this.persistSessions();
      this.scrollBottom();

      try {
        const r = await this.apiFetch('/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            message,
            provider: this.selectedProvider,
            model: this.selectedModel || undefined,
            history,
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
        assistant.isError = true;
        assistant.text += `\n[连接错误] ${e.message}`;
      } finally {
        assistant.streaming = false;
        if (Array.isArray(assistant.tools)) {
          for (const t of assistant.tools) {
            if (!t.done) {
              t.done = true;
              if (t.durationMs == null) t.durationMs = 0;
            }
          }
        }
        this.busy = false;
        const target = this.sessions.find((s) => s.id === this.activeSessionId);
        if (target) {
          target.messages = this.messages;
          target.updatedAt = Date.now();
        }
        this.persistSessions();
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
        assistant.tools.push({
          toolCallId: data.toolCallId || '',
          tool: data.tool,
          args: data.args,
          summary: summarizeToolArgs(data.tool, data.args),
          isError: false,
          durationMs: null,
          done: false,
        });
      } else if (event === 'tool_result') {
        const target =
          (data.toolCallId &&
            assistant.tools.find((t) => t.toolCallId === data.toolCallId)) ||
          assistant.tools.find((t) => !t.done && t.tool === data.tool) ||
          assistant.tools.find((t) => !t.done) ||
          assistant.tools[assistant.tools.length - 1];
        if (target) {
          target.done = true;
          target.durationMs =
            typeof data.durationMs === 'number' ? data.durationMs : 0;
          target.isError = Boolean(data.isError);
        }
      } else if (event === 'error') {
        assistant.isError = true;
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

<style lang="scss" scoped>
$surface: #ffffff;
$surface-subtle: #f4f4f4;
$border-subtle: #e6e6e6;
$border-strong: #d8d8d8;
$ink-primary: #161616;
$ink-secondary: #525252;
$accent: #2d60e5;
$ok: #0a7d06;
$err: #da1416;
$warn-bg: #fef7e0;
$warn-border: #efc100;

// 形状语言三档 token（6px 圆角家族 + 控件统一高 32px）
$radius-control: 6px;
$radius-container: 8px;
$radius-bubble: 10px;
$control-height: 32px;

.ai-console {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1120px;
  min-height: calc(100vh - 130px);
  margin: 0 auto;
  color: $ink-primary;
}

/* 顶部工作栏 */
.ai-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.5rem 0 0.75rem;
  border-bottom: 1px solid $border-subtle;
  margin-bottom: 1rem;
}

.topbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

/* 左侧历史会话抽屉 */
.history-drawer-body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.75rem 0.9rem 2rem;
}

.quota-box {
  padding: 0.6rem 0.75rem;
  border: 1px solid $border-subtle;
  border-radius: $radius-control;
  background: $surface-subtle;
  font-size: 0.78rem;
  color: $ink-secondary;

  &.is-warn {
    border-color: $warn-border;
    background: $warn-bg;
    color: $ink-primary;
  }
}

.quota-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.4rem;
}

.quota-num {
  font-weight: 600;
  color: $ink-primary;
  font-variant-numeric: tabular-nums;
}

.quota-track {
  height: 4px;
  border-radius: $radius-control;
  background: $border-strong;
  overflow: hidden;
}

.quota-fill {
  height: 100%;
  background: $accent;
  transition: width 160ms ease;

  .quota-box.is-warn & {
    background: #9a7400;
  }
}

.quota-warn-text {
  margin-top: 0.45rem;
  font-size: 0.76rem;
  line-height: 1.4;
  color: $ink-primary;
}

.history-actions {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.new-chat-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  width: 100%;
  height: $control-height;
  padding: 0 0.85rem;
  border: 1px solid $accent;
  border-radius: $radius-control;
  background: $accent;
  color: $surface;
  font-size: 0.86rem;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 160ms ease,
    border-color 160ms ease;

  &:hover:not(:disabled) {
    background: #1f4fd4;
    border-color: #1f4fd4;
  }

  &:focus-visible {
    outline: 2px solid $accent;
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.history-util-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.1rem 0.15rem 0.25rem;
  border-bottom: 1px solid $border-subtle;
}

.util-link {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.25rem 0.45rem;
  border: none;
  border-radius: $radius-control;
  background: transparent;
  color: $ink-secondary;
  font-size: 0.78rem;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease;

  &:hover:not(:disabled) {
    background: $surface-subtle;
    color: $ink-primary;
  }

  &.is-danger:hover:not(:disabled) {
    background: rgba(218, 20, 22, 0.08);
    color: $err;
  }

  &:focus-visible {
    outline: 2px solid $accent;
    outline-offset: 1px;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.clear-confirm-group {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.confirm-pill {
  padding: 0.2rem 0.55rem;
  border: 1px solid $border-strong;
  border-radius: $radius-control;
  background: $surface;
  color: $ink-primary;
  font-size: 0.75rem;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    border-color 150ms ease;

  &:hover:not(:disabled) {
    background: $surface-subtle;
  }

  &.is-danger {
    border-color: $err;
    background: $err;
    color: $surface;

    &:hover:not(:disabled) {
      background: #b81113;
      border-color: #b81113;
    }
  }
}

.history-empty {
  padding: 1.5rem 0.5rem;
  text-align: center;
  font-size: 0.84rem;
  color: $ink-secondary;
  line-height: 1.5;
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.history-item {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  border: 1px solid $border-subtle;
  border-radius: $radius-control;
  background: $surface;
  transition:
    border-color 160ms ease,
    background-color 160ms ease;

  &:hover {
    border-color: $border-strong;
    background: $surface-subtle;
  }

  &.is-active {
    border-color: $accent;
    background: $surface-subtle;
  }
}

.history-item-main {
  flex: 1;
  min-width: 0;
  padding: 0.5rem 0.55rem 0.5rem 0.7rem;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid $accent;
    outline-offset: -2px;
    border-radius: $radius-control;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.65;
  }
}

.history-item-title {
  font-size: 0.84rem;
  font-weight: 500;
  color: $ink-primary;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-item-meta {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin-top: 0.2rem;
  font-size: 0.74rem;
  color: $ink-secondary;
  font-variant-numeric: tabular-nums;
}

.history-item-actions {
  display: flex;
  align-items: center;
  gap: 0.1rem;
  padding-right: 0.35rem;
  flex-shrink: 0;
}

.mini-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  border-radius: $radius-control;
  background: transparent;
  color: $ink-secondary;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease;

  &:hover:not(:disabled) {
    background: $border-subtle;
    color: $ink-primary;
  }

  &.is-danger:hover:not(:disabled) {
    background: rgba(218, 20, 22, 0.1);
    color: $err;
  }

  &:focus-visible {
    outline: 2px solid $accent;
    outline-offset: 1px;
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  svg {
    fill: currentColor;
  }
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  height: $control-height;
  padding: 0 0.7rem;
  border: 1px solid $border-strong;
  border-radius: $radius-control;
  background: $surface;
  color: $ink-primary;
  font-size: 0.83rem;
  font-weight: 500;
  cursor: pointer;
  transition:
    border-color 160ms ease,
    background-color 160ms ease;

  &:hover {
    border-color: $accent;
    background: $surface-subtle;
  }

  &:focus-visible {
    outline: 2px solid $accent;
    outline-offset: 2px;
  }
}

.status-pill-label {
  max-width: 360px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.status-pill-chevron {
  fill: $ink-secondary;
  flex-shrink: 0;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;

  &.is-ready {
    background: $ok;
  }

  &.is-idle {
    background: #999999;
  }
}

.topbar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.topbar-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  height: $control-height;
  padding: 0 0.65rem;
  border: 1px solid $border-strong;
  border-radius: $radius-control;
  background: $surface;
  color: $ink-primary;
  font-size: 0.83rem;
  font-weight: 500;
  cursor: pointer;
  transition:
    border-color 160ms ease,
    background-color 160ms ease;

  &:hover:not(:disabled) {
    border-color: $accent;
    background: $surface-subtle;
  }

  &:focus-visible {
    outline: 2px solid $accent;
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.btn-icon {
  fill: currentColor;
  flex-shrink: 0;
}

.count-chip {
  display: inline-block;
  padding: 0 0.35rem;
  border-radius: $radius-control;
  background: $surface-subtle;
  color: $ink-secondary;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}

/* 会话过期横幅 */
.session-banner {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.6rem 0.9rem;
  margin-bottom: 1rem;
  border: 1px solid $warn-border;
  border-radius: $radius-control;
  background: $warn-bg;
  color: $ink-primary;
  font-size: 0.875rem;
}

.banner-icon {
  fill: #9a7400;
}

/* 右侧 Provider 配置抽屉 */
.drawer-body {
  padding: 0.75rem 1rem 2rem;
}

.provider-group {
  margin-bottom: 1.5rem;
}

.group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.78rem;
  font-weight: 600;
  color: $ink-secondary;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  padding: 0 0.25rem 0.45rem;
  border-bottom: 1px solid $border-subtle;
  margin-bottom: 0.5rem;
}

.group-count {
  font-variant-numeric: tabular-nums;
}

.provider-list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.provider-item {
  border: 1px solid $border-subtle;
  border-radius: $radius-control;
  background: $surface;
  transition: border-color 160ms ease;

  &.is-expanded {
    border-color: $accent;
  }
}

.provider-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  width: 100%;
  padding: 0.55rem 0.7rem;
  border: none;
  background: transparent;
  color: $ink-primary;
  font-size: 0.875rem;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: $surface-subtle;
  }

  &:focus-visible {
    outline: 2px solid $accent;
    outline-offset: -2px;
  }
}

.provider-name {
  font-weight: 500;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.provider-state {
  font-size: 0.76rem;
  flex-shrink: 0;

  &.is-ready {
    color: $ok;
    font-weight: 500;
  }

  &.is-idle {
    color: $ink-secondary;
  }
}

.row-chevron {
  fill: $ink-secondary;
  flex-shrink: 0;
  transition: transform 160ms ease;

  &.is-rotated {
    transform: rotate(90deg);
  }
}

.provider-form {
  padding: 0.7rem 0.75rem 0.8rem;
  border-top: 1px solid $border-subtle;
  background: $surface-subtle;
}

.field-label {
  display: block;
  font-size: 0.78rem;
  font-weight: 500;
  color: $ink-secondary;
  margin-bottom: 0.25rem;
}

.secret-input-wrap {
  position: relative;
  display: flex;
  align-items: center;

  input {
    padding-right: 2.1rem;
  }
}

.eye-btn {
  position: absolute;
  right: 0.35rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  background: transparent;
  color: $ink-secondary;
  cursor: pointer;
  border-radius: $radius-control;

  &:hover {
    color: $ink-primary;
    background: $border-subtle;
  }

  svg {
    fill: currentColor;
  }
}

.form-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.65rem;
}

.icon-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  border-radius: $radius-control;
}

.form-feedback {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  margin-top: 0.55rem;
  font-size: 0.8rem;
  line-height: 1.4;

  &.is-ok {
    color: $ok;
  }

  &.is-err {
    color: $err;
  }
}

.feedback-icon {
  fill: currentColor;
  flex-shrink: 0;
  margin-top: 2px;
}

/* 空状态 */
.ai-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem 0.5rem 3rem;
}

.empty-inner {
  width: 100%;
  max-width: 780px;
}

.empty-title {
  font-size: 1.5rem;
  font-weight: 600;
  color: $ink-primary;
  margin: 0 0 0.4rem;
}

.empty-sub {
  font-size: 0.92rem;
  color: $ink-secondary;
  margin: 0 0 1.25rem;
}

.setup-callout {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 0.85rem;
  margin-bottom: 1rem;
  border: 1px solid $border-strong;
  border-radius: $radius-control;
  background: $surface-subtle;
  font-size: 0.85rem;
  color: $ink-primary;
}

/* 共享输入框 */
.composer {
  width: 100%;
  border: 1px solid $border-strong;
  border-radius: $radius-container;
  padding: 0.7rem 0.85rem 0.65rem;
  background: $surface;
  box-shadow: 0 2px 8px rgba(22, 22, 22, 0.05);
  transition:
    border-color 160ms ease,
    box-shadow 160ms ease;

  &:focus-within {
    border-color: $accent;
    box-shadow: 0 0 0 2px rgba(45, 96, 229, 0.16);
  }
}

.composer-input {
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  resize: none;
  color: $ink-primary;
  font: inherit;
  font-size: 0.94rem;
  line-height: 1.5;

  &::placeholder {
    color: #666666;
  }
}

.composer-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.55rem;
  padding-top: 0.5rem;
  border-top: 1px solid $border-subtle;
}

.sel-provider,
.sel-model {
  height: $control-height;
  padding: 0 2.25rem 0 0.7rem;
  border: 1px solid $border-strong !important; // 压过 _forms.scss:21-26
  border-radius: $radius-control;
  background-color: $surface !important;
  color: $ink-primary !important; // 压过 _forms.scss:54 无条件 color !important
  font-size: 0.83rem; // 全局 font-size 无 !important，scoped 特异性胜出
  font-weight: 400;
  transition:
    border-color 160ms ease,
    background-color 160ms ease;
  // 替换 bootstrap 默认黑色箭头为 $ink-secondary（#525252）色箭头（data-uri svg，右 0.7rem 居中，no-repeat）
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23525252' d='M3 4.5 6 7.5 9 4.5' stroke='%23525252' stroke-width='1.5' fill='none' stroke-linecap='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 0.7rem center;
  appearance: none;

  &:hover:not(:disabled) {
    border-color: $accent !important;
    background-color: $surface-subtle !important;
  }

  &:active {
    border: 1px solid $accent !important; // 对等压制 _forms.scss:27-30（$primary 同为 #2d60e5，显式化消除级联顺序歧义）
  }

  &:focus {
    outline: 2px solid $accent;
    outline-offset: 2px;
    box-shadow: none !important; // 压掉全局 inset 双环
    background-color: $surface !important;
  }

  &:disabled {
    border-color: $border-subtle !important;
    background-color: $surface-subtle !important;
    color: $ink-secondary !important; // 压过 :54 基础态 !important，否则禁用文字仍为深色 #161616
  }
}

.sel-provider {
  max-width: 220px;
}

.sel-model {
  max-width: 240px;
}

.send-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 78px;
  justify-content: center;
  height: $control-height;
  border-radius: $radius-control;
  font-size: 0.83rem;
}

.page-btn {
  border-radius: $radius-control;
}

/* 4 个 BMC 快捷诊断入口 */
.quick-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.65rem;
  margin-top: 1rem;

  @media (max-width: 640px) {
    grid-template-columns: 1fr;
  }
}

.quick-item {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid $border-subtle;
  border-radius: $radius-control;
  background: $surface;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 160ms ease,
    background-color 160ms ease;

  &:hover:not(:disabled) {
    border-color: $accent;
    background: $surface-subtle;
  }

  &:focus-visible {
    outline: 2px solid $accent;
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.quick-title {
  font-size: 0.86rem;
  font-weight: 600;
  color: $ink-primary;
}

.quick-desc {
  font-size: 0.78rem;
  color: $ink-secondary;
  line-height: 1.4;
}

/* 对话态 */
.ai-conversation {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.messages {
  flex: 1;
  overflow-y: auto;
  padding: 0.25rem 0 1.25rem;
}

.messages-column {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
}

.msg {
  display: flex;
  margin-bottom: 1.25rem;

  &.user {
    justify-content: flex-end;
  }

  &.assistant {
    justify-content: flex-start;
  }
}

.user-capsule {
  max-width: 78%;
  padding: 0.65rem 0.9rem;
  border: 1px solid $border-subtle;
  border-radius: $radius-bubble;
  background: $surface-subtle;
  color: $ink-primary;
  font-size: 0.93rem;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

.assistant-block {
  width: 100%;
  max-width: 72ch;
}

/* 结构化工具执行卡片 */
.tools-stack {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-bottom: 0.65rem;
}

.tool-card {
  border: 1px solid $border-subtle;
  border-radius: $radius-control;
  background: $surface-subtle;
  font-size: 0.8rem;

  &.is-error {
    border-color: rgba(218, 20, 22, 0.35);
    background: #fff5f5;
  }
}

.tool-summary {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.4rem 0.65rem;
  cursor: pointer;
  list-style: none;
  color: $ink-primary;

  &::-webkit-details-marker {
    display: none;
  }
}

.tool-pulse {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: $accent;
  flex-shrink: 0;
  animation: pulse 1.2s ease-in-out infinite;
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.3;
  }
}

.tool-state-icon {
  flex-shrink: 0;

  &.is-ok {
    fill: $ok;
  }

  &.is-err {
    fill: $err;
  }
}

.tool-kind-icon {
  fill: $ink-secondary;
  flex-shrink: 0;
}

.tool-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-weight: 600;
  color: $ink-primary;
  background: transparent;
  padding: 0;
}

.tool-arg-preview {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: $ink-secondary;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.tool-duration {
  margin-left: auto;
  color: $ink-secondary;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.tool-args {
  margin: 0;
  padding: 0.55rem 0.75rem;
  border-top: 1px solid $border-subtle;
  background: $surface;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.76rem;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
  border-radius: 0 0 6px 6px;
}

/* 助手富文本排版 */
.assistant-prose {
  font-size: 0.94rem;
  line-height: 1.62;
  color: $ink-primary;
  word-break: break-word;

  ::v-deep .md-heading {
    font-weight: 600;
    font-size: 1rem;
    margin: 0.75rem 0 0.3rem;
  }

  ::v-deep .md-line {
    margin: 0.15rem 0;
  }

  ::v-deep .md-spacer {
    height: 0.55rem;
  }

  ::v-deep .md-list {
    margin: 0.35rem 0 0.55rem;
    padding-left: 1.35rem;
  }

  ::v-deep .md-inline-code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.85em;
    padding: 0.08rem 0.32rem;
    border-radius: $radius-control;
    background: $surface-subtle;
    border: 1px solid $border-subtle;
    color: $ink-primary;
  }

  ::v-deep .md-code {
    margin: 0.55rem 0;
    padding: 0.7rem 0.85rem;
    border: 1px solid $border-subtle;
    border-radius: $radius-control;
    background: $surface-subtle;
    overflow-x: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.82rem;
    line-height: 1.48;
  }
}

.stream-cursor {
  display: inline-block;
  width: 7px;
  height: 1em;
  vertical-align: -2px;
  background: $accent;
  animation: blink 1s step-start infinite;
}

@keyframes blink {
  50% {
    opacity: 0;
  }
}

.composer-dock-wrap {
  position: sticky;
  bottom: 0;
  padding: 0.75rem 0 0.5rem;
  background: $surface;
  border-top: 1px solid $border-subtle;
}

.composer.docked {
  max-width: 820px;
  margin: 0 auto;
}
</style>
