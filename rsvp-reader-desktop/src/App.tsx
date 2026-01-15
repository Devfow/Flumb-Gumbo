import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'; // Added useCallback
import Header from './components/Header';
import BookCard from './components/BookCard';
import RSVPPlayer from './components/RSVPPlayer';
import ReaderControls from './components/ReaderControls';
import { Book, Chapter, DiscoveredBook, ReadingProgress } from './types'; // Import ReadingProgress
import { parsePdf, parseTxt, parseDocx, parseEpub } from './lib/parser';
import { electronAPI } from './lib/api';

// Helper to determine focal point (same as before)
const calculateFocalPoint = (word: string): number => {
  const length = word.length;
  if (length <= 1) return 0;
  if (length <= 5) return 1;
  if (length <= 9) return 2;
  if (length <= 13) return 3;
  return 4;
};

function App() {
  const [view, setView] = useState<'library' | 'reader'>('library');
  const [discoveredBooks, setDiscoveredBooks] = useState<DiscoveredBook[]>([]);
  const [selectedBookPath, setSelectedBookPath] = useState<string | null>(null);
  const [parsedBook, setParsedBook] = useState<Book | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reader State
  const [currentChapterIndex, setCurrentChapterIndex] = useState(0);
  const [words, setWords] = useState<string[]>([]);
  const [currentWordIndex, setCurrentWordIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [wpm, setWpm] = useState(300);
  const [fontSize, setFontSize] = useState(32);
  const [isAutonextEnabled, setIsAutonextEnabled] = useState(false);

  // Load discovered books from backend
  useEffect(() => {
    const loadBooks = async () => {
      try {
        const books = await electronAPI.listEbooks();
        setDiscoveredBooks(books);
      } catch (err) {
        console.error("Failed to list ebooks:", err);
        setError("Failed to load ebooks from the 'ebooks' folder.");
      }
    };
    loadBooks();
  }, []);

  // Process chapter content into words
  useEffect(() => {
    if (parsedBook && parsedBook.chapters[currentChapterIndex]) {
      const content = parsedBook.chapters[currentChapterIndex].content;
      const processedWords = content.trim().split(/\s+/).filter(Boolean);
      setWords(processedWords);
    } else {
      // If parsedBook or currentChapter is null/undefined, clear words
      setWords([]);
      setCurrentWordIndex(0);
    }
  }, [parsedBook, currentChapterIndex]);

  // Save Reading Progress (new function)
  const saveReadingProgress = useCallback(async () => {
    if (parsedBook && selectedBookPath) {
      const progress: ReadingProgress = {
        bookId: parsedBook.id,
        chapterIndex: currentChapterIndex,
        wordIndex: currentWordIndex,
      };
      try {
        await electronAPI.saveReadingProgress(parsedBook.id, progress);
        console.log(`[Renderer Process] Saved progress for book ${parsedBook.id}`);
      } catch (err) {
        console.error(`[Renderer Process] Failed to save progress for book ${parsedBook.id}:`, err);
      }
    }
  }, [parsedBook, selectedBookPath, currentChapterIndex, currentWordIndex]);

  // The RSVP engine
  useEffect(() => {
    if (isPlaying && words.length > 0) {
      const interval = setInterval(() => {
        setCurrentWordIndex((prevIndex) => {
          if (prevIndex >= words.length - 1) {
            setIsPlaying(false); // Stop at the end of the chapter
            // New: Check for autonext
            if (isAutonextEnabled && parsedBook && currentChapterIndex < parsedBook.chapters.length - 1) {
              setCurrentChapterIndex(currentChapterIndex + 1);
              setIsPlaying(true); // Continue playing in the next chapter
            } else {
              // If not autonext or last chapter, save progress when chapter ends
              saveReadingProgress();
            }
            return prevIndex;
          }
          return prevIndex + 1;
        });
      }, (60 / wpm) * 1000);

      return () => {
        clearInterval(interval);
        // Save progress when playback stops (e.g., paused or component unmounts)
        saveReadingProgress();
      };
    }
  }, [isPlaying, wpm, words, isAutonextEnabled, parsedBook, currentChapterIndex, saveReadingProgress, currentWordIndex]); // Added saveReadingProgress to dependencies

  // Memoized values for rendering
  const currentWord = useMemo(() => words[currentWordIndex] || "", [words, currentWordIndex]);
  const focalPointIndex = useMemo(() => calculateFocalPoint(currentWord), [currentWord]);
  const progress = useMemo(() => (words.length > 0 ? (currentWordIndex / (words.length - 1)) * 100 : 0), [currentWordIndex, words.length]);

  // Calculate estimated time remaining (new)
  const estimatedTimeRemaining = useMemo(() => {
    if (!parsedBook || wpm === 0) return "N/A";

    let remainingWords = 0;
    // Words remaining in current chapter
    if (words.length > 0) {
      remainingWords += (words.length - 1) - currentWordIndex;
    }

    // Words in subsequent chapters
    for (let i = currentChapterIndex + 1; i < parsedBook.chapters.length; i++) {
      const chapterWords = parsedBook.chapters[i].content.trim().split(/\s+/).filter(Boolean);
      remainingWords += chapterWords.length;
    }

    const minutesRemaining = remainingWords / wpm;
    const hours = Math.floor(minutesRemaining / 60);
    const minutes = Math.round(minutesRemaining % 60);

    if (hours > 0) {
      return `${hours}h ${minutes}m remaining`;
    } else if (minutes > 0) {
      return `${minutes}m remaining`;
    } else if (remainingWords > 0) {
      return "< 1m remaining";
    } else {
      return "Finished";
    }
  }, [parsedBook, wpm, words, currentWordIndex, currentChapterIndex]);

  // Handlers for ReaderControls
  const togglePlay = () => setIsPlaying(!isPlaying);
  const resetChapter = () => setCurrentWordIndex(0);
  const nextChapter = () => {
    if (parsedBook && currentChapterIndex < parsedBook.chapters.length - 1) {
      setCurrentChapterIndex(currentChapterIndex + 1);
    }
  };
  const prevChapter = () => {
    if (currentChapterIndex > 0) {
      setCurrentChapterIndex(currentChapterIndex - 1);
    }
  };
  const handleBackToLibrary = async () => {
    await saveReadingProgress(); // Save progress before leaving
    setParsedBook(null);
    setSelectedBookPath(null);
    setCurrentChapterIndex(0);
    setIsPlaying(false);
    setWords([]);
    setCurrentWordIndex(0);
    setIsAutonextEnabled(false);
    setView('library');
  };

  const handleProgressBarClick = useCallback((percentage: number) => {
    if (words.length > 0) {
      const newWordIndex = Math.floor((words.length - 1) * (percentage / 100));
      setCurrentWordIndex(newWordIndex);
    }
  }, [words.length]);

  // Handle book selection from library
  const handleBookSelect = async (bookPath: string, fileName: string) => {
    setIsLoading(true);
    setError(null);
    setWords([]);
    setIsAutonextEnabled(false);
    console.log(`[Renderer Process] Attempting to open book: ${fileName}`);
    try {
      const base64Content = await electronAPI.readBookContent(bookPath);
      if (!base64Content) {
        throw new Error("Failed to read book content from file system.");
      }
      console.log(`[Renderer Process] Book content read for: ${fileName}`);

      const fileExtension = fileName.split('.').pop()?.toLowerCase();
      let book: Book | null = null;

      if (fileExtension === 'epub') {
        console.log(`[Renderer Process] Parsing EPUB file: ${fileName}`);
        book = await parseEpub(base64Content, fileName);
      } else if (fileExtension === 'pdf') {
        console.log(`[Renderer Process] Parsing PDF file: ${fileName}`);
        book = await parsePdf(base64Content, fileName);
      } else if (fileExtension === 'txt') {
        console.log(`[Renderer Process] Parsing TXT file: ${fileName}`);
        book = await parseTxt(base64Content, fileName);
      } else if (fileExtension === 'docx') {
        console.log(`[Renderer Process] Parsing DOCX file: ${fileName}`);
        book = await parseDocx(base64Content, fileName);
      } else {
        throw new Error("Unsupported file format.");
      }

      // Calculate total words for the book
      if (book) {
        book.id = bookPath; // Use bookPath as a stable ID
        book.totalWords = book.chapters.reduce((acc, chapter) => {
          return acc + chapter.content.trim().split(/\s+/).filter(Boolean).length;
        }, 0);
      }

      setParsedBook(book);
      setSelectedBookPath(bookPath);
      setCurrentChapterIndex(0); // Default to start of book

      // Load reading progress for this book
      if (book) {
        const savedProgress = await electronAPI.loadReadingProgress(book.id);
        if (savedProgress) {
          console.log(`[Renderer Process] Loaded saved progress for book ${book.id}:`, savedProgress);
          setCurrentChapterIndex(savedProgress.chapterIndex);
          setCurrentWordIndex(savedProgress.wordIndex);
        } else {
          setCurrentWordIndex(0); // Only reset if no saved progress
        }
      }

      setView('reader');
      console.log(`[Renderer Process] Book ${fileName} loaded into reader view.`);
    } catch (err: any) {
      console.error("[Renderer Process] Error parsing book:", err);
      setError(`Failed to parse book: ${err.message || 'Unknown error'}`);
    } finally {
      setIsLoading(false);
    }
  };

  // Render the appropriate view
  if (view === 'library') {
    return (
      <div className="min-h-screen bg-gray-900 text-white p-8">
        <Header />
        <h2 className="text-3xl font-bold text-center mb-8">Your Ebook Library</h2>
        {isLoading && <p className="text-center text-lg">Loading books...</p>}
        {error && <p className="text-center text-red-500 text-lg">{error}</p>}
        {discoveredBooks.length === 0 && !isLoading && !error ? (
          <div className="text-center py-16 border-2 border-dashed border-gray-600 rounded-lg">
            <p className="text-xl text-gray-400">No ebooks found in the 'ebooks' folder.</p>
            <p className="text-gray-500 mt-2">Please place your .epub, .pdf, .txt, or .docx files in the 'ebooks' folder next to the application executable.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
            {discoveredBooks.map((dBook) => (
              <BookCard 
                key={dBook.path} 
                book={{ id: dBook.path, title: dBook.name, coverImage: null, chapters: [], format: dBook.name.split('.').pop() as any, totalWords: 0 }} // Added totalWords 
                onClick={() => handleBookSelect(dBook.path, dBook.name)} 
              />
            ))}
          </div>
        )}
      </div>
    );
  } else { // view === 'reader'
    if (!parsedBook) {
      return <div className="min-h-screen bg-gray-900 text-white p-8 text-center">Loading reader...</div>;
    }
    
    // Render RSVPPlayer for all formats
    const currentChapter = parsedBook.chapters[currentChapterIndex];
    return (
      <div className="min-h-screen bg-gray-900 text-white p-8 flex flex-col">
        <Header />
        <div className="flex-grow flex flex-col justify-center items-center">
          <RSVPPlayer word={currentWord} focalPointIndex={focalPointIndex} fontSize={fontSize} />
        </div>
        <ReaderControls
          wpm={wpm}
          setWpm={setWpm}
          setFontSize={setFontSize}
          fontSize={fontSize}
          isPlaying={isPlaying}
          togglePlay={togglePlay}
          progress={progress}
          chapterTitle={currentChapter?.title || "Chapter"}
          currentChapter={currentChapterIndex}
          totalChapters={parsedBook.chapters.length}
          nextChapter={nextChapter}
          prevChapter={prevChapter}
          resetChapter={resetChapter}
          onBack={handleBackToLibrary}
          isAutonextEnabled={isAutonextEnabled}
          toggleAutonext={() => setIsAutonextEnabled(!isAutonextEnabled)}
          estimatedTimeRemaining={estimatedTimeRemaining} // Pass estimated time
          onProgressBarClick={handleProgressBarClick}
        />
      </div>
    );
  }
}

export default App;