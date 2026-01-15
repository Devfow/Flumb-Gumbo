import { Play, Pause, Rewind, FastForward, RefreshCw, FileText, TextQuote, ArrowLeft } from 'lucide-react';

type ReaderControlsProps = {
  wpm: number;
  setWpm: (wpm: number) => void;
  fontSize: number;
  setFontSize: (size: number) => void;
  isPlaying: boolean;
  togglePlay: () => void;
  progress: number;
  chapterTitle: string;
  currentChapter: number;
  totalChapters: number;
  nextChapter: () => void;
  prevChapter: () => void;
  resetChapter: () => void;
  onBack: () => void;
  isAutonextEnabled: boolean;
  toggleAutonext: () => void;
  estimatedTimeRemaining: string;
  onProgressBarClick: (newProgress: number) => void; // New prop for handling clicks
};

const ReaderControls = ({
  wpm,
  setWpm,
  fontSize,
  setFontSize,
  isPlaying,
  togglePlay,
  progress,
  chapterTitle,
  currentChapter,
  totalChapters,
  nextChapter,
  prevChapter,
  resetChapter,
  onBack,
  isAutonextEnabled,
  toggleAutonext,
  estimatedTimeRemaining,
  onProgressBarClick, // Destructure new prop
}: ReaderControlsProps) => {
  const handleProgressBarClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const progressBar = event.currentTarget;
    const rect = progressBar.getBoundingClientRect();
    const clickX = event.clientX - rect.left; // X position within the element
    const percentage = (clickX / rect.width) * 100;
    onProgressBarClick(percentage);
  };

  return (
    <div className="w-full max-w-4xl mx-auto mt-6 p-6 bg-gray-800 rounded-lg shadow-lg space-y-6">
      {/* Top Bar with Back button and Chapter Info */}
      <div className="flex items-center justify-between text-lg">
        <button
          onClick={onBack}
          className="p-2 rounded-full bg-gray-700 hover:bg-gray-600 transition-colors"
          title="Back to Library"
        >
          <ArrowLeft size={24} />
        </button>
        <div className="text-center w-full px-4">
          <p className="font-bold truncate">{chapterTitle}</p>
          <p className="text-sm text-gray-400">
            Chapter {currentChapter + 1} of {totalChapters}
          </p>
          {/* New: Display estimated time remaining */}
          <p className="text-sm text-gray-400">{estimatedTimeRemaining}</p>
        </div>
        <div className="w-10 h-10" /> {/* Spacer to balance the back button */}
      </div>

      {/* Progress Bar */}
      <div onClick={handleProgressBarClick} className="relative w-full cursor-pointer">
        <progress
          value={progress}
          max="100"
          className="w-full h-2 [&::-webkit-progress-bar]:rounded-lg [&::-webkit-progress-bar]:bg-gray-600 [&::-webkit-progress-value]:rounded-lg [&::-webkit-progress-value]:bg-blue-500"
        ></progress>
      </div>

      {/* Main Controls */}
      <div className="flex items-center justify-center gap-8">
        <button
          onClick={prevChapter}
          disabled={currentChapter <= 0}
          className="p-3 rounded-full bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          title="Previous Chapter"
        >
          <Rewind size={28} />
        </button>
        <button
          onClick={togglePlay}
          className="p-4 rounded-full bg-blue-600 hover:bg-blue-700 text-white transition-transform duration-200 ease-in-out hover:scale-105"
          title={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? <Pause size={40} className="fill-current" /> : <Play size={40} className="fill-current" />}
        </button>
        <button
          onClick={nextChapter}
          disabled={currentChapter >= totalChapters - 1}
          className="p-3 rounded-full bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          title="Next Chapter"
        >
          <FastForward size={28} />
        </button>
        {/* Autonext Button */}
        <button
          onClick={toggleAutonext}
          className={`px-4 py-2 rounded-lg transition-colors ${isAutonextEnabled ? 'bg-green-600 hover:bg-green-700' : 'bg-gray-700 hover:bg-gray-600'}`}
          title="Toggle Autonext Chapter"
        >
          Autonext: {isAutonextEnabled ? 'On' : 'Off'}
        </button>
      </div>

      {/* Settings Sliders */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
        <div className="space-y-2">
          <label htmlFor="wpm-slider" className="flex items-center gap-2 text-gray-300">
            <TextQuote size={20} />
            <span>Words Per Minute: {wpm}</span>
          </label>
          <input
            id="wpm-slider"
            type="range"
            min="50"
            max="1500"
            step="10"
            value={wpm}
            onChange={(e) => setWpm(Number(e.target.value))}
            className="w-full h-2 bg-gray-600 rounded-lg appearance-none cursor-pointer"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="fontsize-slider" className="flex items-center gap-2 text-gray-300">
            <FileText size={20} />
            <span>Font Size: {fontSize}</span>
          </label>
          <input
            id="fontsize-slider"
            type="range"
            min="16"
            max="72"
            step="1"
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
            className="w-full h-2 bg-gray-600 rounded-lg appearance-none cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
};

export default ReaderControls;
