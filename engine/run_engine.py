"""PyInstaller entry point for the sidecar."""

import multiprocessing

from localflow_engine.server import main

if __name__ == "__main__":
    multiprocessing.freeze_support()
    main()
