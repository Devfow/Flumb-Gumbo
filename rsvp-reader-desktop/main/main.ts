import { app, BrowserWindow, ipcMain, IpcMainInvokeEvent, protocol, net } from 'electron';
import path from 'path';
import fs from 'fs';
import os from 'os';
import util from 'util';
import { exec } from 'child_process';

interface ReadingProgress {
  [key: string]: any;
}

const execPromise = util.promisify(exec);

// --- Determine paths ---
const isDev = !app.isPackaged;
// In production, app.getAppPath() points to the app.asar archive.
// We need a user-writable location for the ebooks folder.
const ebooksFolderPath = path.join(app.getPath('userData'), 'ebooks');
const tempEpubExtractionPath = path.join(os.tmpdir(), 'rsvp-reader-epubs');
const readingProgressFilePath = path.join(app.getPath('userData'), 'reading-progress.json'); // New: Path for reading progress

// --- Create ebooks folder if it doesn't exist ---
if (!fs.existsSync(ebooksFolderPath)) {
  console.log(`Ebooks folder not found. Creating at: ${ebooksFolderPath}`);
  // Use recursive: true to create parent directories if they don't exist
  fs.mkdirSync(ebooksFolderPath, { recursive: true });
}

// --- Create temp EPUB extraction folder if it doesn't exist ---
if (!fs.existsSync(tempEpubExtractionPath)) {
  console.log(`Temp EPUB extraction folder not found. Creating at: ${tempEpubExtractionPath}`);
  fs.mkdirSync(tempEpubExtractionPath, { recursive: true });
}



function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), 
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true, // Re-enabled for security
    },
  });

  // Always open DevTools for debugging
  win.webContents.openDevTools();

  // Load the app
  if (isDev) {
    win.loadURL('http://localhost:5173'); // Vite dev server URL
  } else {
    win.loadURL(`file://${path.join(__dirname, 'renderer/index.html')}`);
  }
}

// --- App Lifecycle ---
app.whenReady().then(() => {
  

  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// --- IPC Handlers (Backend Logic) ---

// Handler to list ebooks
ipcMain.handle('list-ebooks', async () => {
  try {
    const files = fs.readdirSync(ebooksFolderPath);
    const supportedFiles = files.filter((file: string) => 
      file.endsWith('.epub') || file.endsWith('.pdf') || file.endsWith('.txt') || file.endsWith('.docx')
    );
    return supportedFiles.map((file: string) => ({
      name: file,
      path: path.join(ebooksFolderPath, file)
    }));
  } catch (error) {
    console.error('Failed to list ebooks:', error);
    return [];
  }
});

// Handler to read a single book's content
ipcMain.handle('read-book-content', async (event: IpcMainInvokeEvent, filePath: string) => {
  try {
    // Security check: ensure the file path is within the ebooks folder
    const normalizedEbooksPath = path.normalize(ebooksFolderPath);
    const normalizedFilePath = path.normalize(filePath);

    if (!normalizedFilePath.startsWith(normalizedEbooksPath)) {
      throw new Error('File access restricted to ebooks folder.');
    }

    const content = fs.readFileSync(filePath);
    return content.toString('base64'); // Send content as base64
  } catch (error) {
    console.error(`Failed to read book content for ${filePath}:`, error);
    return null;
  }
});

// Handler to extract EPUB to a temporary directory
ipcMain.handle('extract-epub', async (event: IpcMainInvokeEvent, base64Content: string, bookId: string): Promise<string | null> => {
  console.log(`[Main Process] Attempting to extract EPUB for bookId: ${bookId}`);
  try {
    const buffer = Buffer.from(base64Content, 'base64');
    const extractPath = path.join(tempEpubExtractionPath, bookId);

    if (fs.existsSync(extractPath)) {
      console.log(`[Main Process] Clearing previous extraction for bookId: ${bookId}`);
      fs.rmSync(extractPath, { recursive: true, force: true });
    }
    fs.mkdirSync(extractPath, { recursive: true });
    console.log(`[Main Process] Created extraction path: ${extractPath}`);

    // Save the EPUB file temporarily
    const epubFilePath = path.join(extractPath, 'book.epub');
    fs.writeFileSync(epubFilePath, buffer);
    console.log(`[Main Process] Saved temporary EPUB file: ${epubFilePath}`);

    // Use a system command to unzip the EPUB
    // On Windows, 'tar' can handle .zip files
    // On macOS/Linux, 'unzip' is common
    let command = '';
    if (process.platform === 'win32') {
      command = `tar -xf "${epubFilePath}" -C "${extractPath}"`;
    } else {
      command = `unzip -o "${epubFilePath}" -d "${extractPath}"`;
    }
    console.log(`[Main Process] Executing unzip command: ${command}`);
    await execPromise(command);
    console.log(`[Main Process] Unzip command completed for bookId: ${bookId}`);
    fs.unlinkSync(epubFilePath); // Delete the temporary epub file
    console.log(`[Main Process] Deleted temporary EPUB file: ${epubFilePath}`);

    return extractPath;
  } catch (error) {
    console.error(`[Main Process] Failed to extract EPUB for ${bookId}:`, error);
    return null;
  }
});

// Handler to clean up extracted EPUB directory
ipcMain.handle('cleanup-epub', async (event: IpcMainInvokeEvent, bookId: string): Promise<boolean> => {
  console.log(`[Main Process] Attempting to clean up EPUB directory for bookId: ${bookId}`);
  try {
    const extractPath = path.join(tempEpubExtractionPath, bookId);
    if (fs.existsSync(extractPath)) {
      fs.rmSync(extractPath, { recursive: true, force: true });
      console.log(`[Main Process] Cleaned up EPUB directory: ${extractPath}`);
    } else {
      console.log(`[Main Process] EPUB directory not found for cleanup: ${extractPath}`);
    }
    return true;
  } catch (error) {
    console.error(`[Main Process] Failed to clean up EPUB directory for ${bookId}:`, error);
    return false;
  }
});

// New: Handler to save reading progress
ipcMain.handle('save-reading-progress', async (event: IpcMainInvokeEvent, bookId: string, progress: ReadingProgress): Promise<void> => {
  console.log(`[Main Process] Attempting to save reading progress for ${bookId} to ${readingProgressFilePath}`);
  try {
    let allProgress: { [key: string]: ReadingProgress } = {};
    if (fs.existsSync(readingProgressFilePath)) {
      const data = await fs.promises.readFile(readingProgressFilePath, 'utf8');
      allProgress = JSON.parse(data);
    }
    allProgress[bookId] = progress;
    await fs.promises.writeFile(readingProgressFilePath, JSON.stringify(allProgress, null, 2), 'utf8');
    console.log(`[Main Process] Saved reading progress for ${bookId}`);
  } catch (error) {
    console.error(`[Main Process] Failed to save reading progress for ${bookId}:`, error);
  }
});

// New: Handler to load reading progress
ipcMain.handle('load-reading-progress', async (event: IpcMainInvokeEvent, bookId: string): Promise<ReadingProgress | null> => {
  console.log(`[Main Process] Attempting to load reading progress for ${bookId} from ${readingProgressFilePath}`);
  try {
    if (fs.existsSync(readingProgressFilePath)) {
      const data = await fs.promises.readFile(readingProgressFilePath, 'utf8');
      const allProgress: { [key: string]: ReadingProgress } = JSON.parse(data);
      console.log(`[Main Process] Loaded progress for ${bookId}:`, allProgress[bookId]);
      return allProgress[bookId] || null;
    }
    console.log(`[Main Process] No saved reading progress file found at ${readingProgressFilePath}`);
    return null;
  } catch (error) {
    console.error(`[Main Process] Failed to load reading progress for ${bookId}:`, error);
    return null;
  }
});

// Clean up temp EPUB extraction path on app quit
app.on('before-quit', () => {
  if (fs.existsSync(tempEpubExtractionPath)) {
    console.log(`[Main Process] Cleaning up temp EPUB extraction path: ${tempEpubExtractionPath}`);
    fs.rmSync(tempEpubExtractionPath, { recursive: true, force: true });
  }
});
