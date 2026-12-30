import * as vscode from 'vscode';
import { BioCodeWsClient } from './wsClient';
import { BioCodeStatusBar } from './statusBar';
import { StateMutator } from './stateMutator';
import { OllamaClient } from './ollamaClient';
import { HintPanel } from './webview/hintPanel';

let wsClient: BioCodeWsClient | undefined;
let statusBar: BioCodeStatusBar | undefined;

export function activate(context: vscode.ExtensionContext): void {
  const cfg = vscode.workspace.getConfiguration('biocode');
  const wsUrl = cfg.get<string>('wsUrl', 'ws://127.0.0.1:8765/ws');
  const ollamaUrl = cfg.get<string>('ollamaUrl', 'http://127.0.0.1:11434/api/generate');
  const ollamaModel = cfg.get<string>('ollamaModel', 'llama3.2:3b');
  const calmingTheme = cfg.get<string>('calmingTheme', 'Quiet Light');

  let adaptationEnabled = true;
  statusBar = new BioCodeStatusBar();
  const mutator = new StateMutator();
  const ollama = new OllamaClient(ollamaUrl, ollamaModel);

  wsClient = new BioCodeWsClient(
    wsUrl,
    (payload) => {
      statusBar?.update(payload, adaptationEnabled);
      if (adaptationEnabled) {
        void mutator.apply(payload.state, calmingTheme);
      }
    },
    (connected) => {
      if (!connected) statusBar?.setDisconnected();
    }
  );
  wsClient.connect();

  context.subscriptions.push(
    statusBar,
    vscode.commands.registerCommand('biocode.toggleAdaptation', () => {
      adaptationEnabled = !adaptationEnabled;
      vscode.window.showInformationMessage(
        `BioCode adaptive mode ${adaptationEnabled ? 'enabled' : 'paused'}.`
      );
    }),
    vscode.commands.registerCommand('biocode.reconnect', () => {
      wsClient?.connect();
    }),
    vscode.commands.registerCommand('biocode.explainLastError', async () => {
      const editor = vscode.window.activeTextEditor;
      const selection = editor?.selection;
      const selectedText = editor && selection && !selection.isEmpty ? editor.document.getText(selection) : '';
      const errorText =
        selectedText ||
        (await vscode.env.clipboard.readText()) ||
        'No error text selected or found in clipboard.';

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
}
