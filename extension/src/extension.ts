import * as vscode from 'vscode';
import { BioCodeWsClient, DeveloperState } from './wsClient';
import { BioCodeStatusBar } from './statusBar';
import { StateMutator } from './stateMutator';
import { OllamaClient } from './ollamaClient';
import { HintPanel } from './webview/hintPanel';
import { HeatmapPanel } from './webview/heatmapPanel';
import { SignalsTracker } from './signalsTracker';
import { SessionTracker } from './sessionTracker';

let wsClient: BioCodeWsClient | undefined;
let statusBar: BioCodeStatusBar | undefined;
let signals: SignalsTracker | undefined;

export function activate(context: vscode.ExtensionContext): void {
  const cfg = vscode.workspace.getConfiguration('biocode');
  const wsUrl = cfg.get<string>('wsUrl', 'ws://127.0.0.1:8765/ws');
  const ollamaUrl = cfg.get<string>('ollamaUrl', 'http://127.0.0.1:11434/api/generate');
  const ollamaModel = cfg.get<string>('ollamaModel', 'llama3.2:3b');
  const calmingTheme = cfg.get<string>('calmingTheme', 'Quiet Light');

  let adaptationEnabled = true;
  statusBar = new BioCodeStatusBar();
  signals = new SignalsTracker();
  const session = new SessionTracker();
  const mutator = new StateMutator();
  const ollama = new OllamaClient(ollamaUrl, ollamaModel);

  wsClient = new BioCodeWsClient(
    wsUrl,
    (payload) => {
      const ide = signals!.snapshot();
      const activeFile =
        vscode.window.activeTextEditor?.document.fileName.split(/[\\/]/).pop() ??
        ide.latestErrorFile ??
        'workspace';

      const ideBonus =
        Math.min(20, ide.errorCount * 4) +
        Math.min(20, ide.repeatedErrorCount * 6) +
        (ide.tabSwitchesPerMin > 12 ? 12 : 0);

      const combinedRaw = Math.min(100, payload.cognitive_load_index + ideBonus);
      const finalScore = session.record(combinedRaw, activeFile, ide.errorCount);

      const uiState: 'NORMAL' | 'ELEVATED_LOAD' | 'HIGH_FRUSTRATION' | 'FATIGUE_DETECTED' =
        (payload.state as string) === 'FATIGUE_DETECTED' || (payload.state as string) === 'FATIGUE'
          ? 'FATIGUE_DETECTED'
          : finalScore >= 76
          ? 'HIGH_FRUSTRATION'
          : finalScore >= 51
          ? 'ELEVATED_LOAD'
          : 'NORMAL';

      statusBar?.update(
        {
          ...payload,
          cognitive_load_index: finalScore,
          state: payload.state as DeveloperState,
        },
        adaptationEnabled
      );

      if (adaptationEnabled) {
        void mutator.apply(uiState, calmingTheme);
      }
    },
    (connected) => {
      if (!connected) statusBar?.setDisconnected();
    }
  );
  wsClient.connect();

  context.subscriptions.push(
    statusBar,
    signals,
    vscode.commands.registerCommand('biocode.toggleAdaptation', () => {
      adaptationEnabled = !adaptationEnabled;
      vscode.window.showInformationMessage(
        `BioCode adaptive mode ${adaptationEnabled ? 'enabled' : 'paused'}.`
      );
    }),
    vscode.commands.registerCommand('biocode.reconnect', () => {
      wsClient?.connect();
    }),
    vscode.commands.registerCommand('biocode.openHeatmap', () => {
      HeatmapPanel.show(session);
    }),
    vscode.commands.registerCommand('biocode.explainLastError', async () => {
      const editor = vscode.window.activeTextEditor;
      const selection = editor?.selection;
      const selectedText =
        editor && selection && !selection.isEmpty
          ? editor.document.getText(selection)
          : '';
      const diagText = signals?.snapshot().latestDiagnosticText ?? '';
      const errorText =
        selectedText ||
        diagText ||
        (await vscode.env.clipboard.readText()) ||
        'No active error diagnostic or clipboard error found.';

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: 'BioCode is translating the error locally with Ollama...',
        },
        async () => {
          try {
            const explanation = await ollama.explainError(errorText);
            HintPanel.show('Take It Easy — Here Is What Happened', errorText, explanation);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            vscode.window.showErrorMessage(
              `BioCode could not reach Ollama (${msg}). Ensure Ollama is running locally.`
            );
          }
        }
      );
    })
  );
}

export function deactivate(): void {
  wsClient?.dispose();
  statusBar?.dispose();
  signals?.dispose();
}
