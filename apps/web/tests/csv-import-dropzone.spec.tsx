// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CsvImportDropZone } from "@/components/bulk/CsvImportDropZone";

afterEach(() => {
  cleanup();
});

describe("CsvImportDropZone - 準備完了ガード", () => {
  it("isReady=false の間は準備中表示となり、ファイル入力をマウントせずドロップも無視すること", () => {
    const onFileSelected = vi.fn();
    const { container } = render(
      <CsvImportDropZone
        isReady={false}
        isAnalyzing={false}
        progress={{ stage: "", current: 0, total: 0 }}
        onFileSelected={onFileSelected}
        onOpenHelp={vi.fn()}
      />,
    );

    expect(screen.getByText("データを準備中...")).toBeTruthy();
    expect(
      container.querySelector('[data-testid="csv-bulk-file-input"]'),
    ).toBeNull();

    const dropLabel = container.querySelector("label");
    expect(dropLabel).not.toBeNull();
    const csvFile = new File(["Title\nSample"], "sample.csv", {
      type: "text/csv",
    });
    if (dropLabel) {
      fireEvent.drop(dropLabel, {
        dataTransfer: { files: [csvFile] },
      });
    }
    expect(onFileSelected).not.toHaveBeenCalled();
  });

  it("isReady=true になるとファイル入力がマウントされ、CSV選択時に onFileSelected が呼ばれること", () => {
    const onFileSelected = vi.fn();
    const { container } = render(
      <CsvImportDropZone
        isReady={true}
        isAnalyzing={false}
        progress={{ stage: "", current: 0, total: 0 }}
        onFileSelected={onFileSelected}
        onOpenHelp={vi.fn()}
      />,
    );

    const fileInput = container.querySelector(
      '[data-testid="csv-bulk-file-input"]',
    ) as HTMLInputElement | null;
    expect(fileInput).not.toBeNull();

    const csvFile = new File(["Title\nSample"], "sample.csv", {
      type: "text/csv",
    });
    if (fileInput) {
      fireEvent.change(fileInput, { target: { files: [csvFile] } });
    }
    expect(onFileSelected).toHaveBeenCalledTimes(1);
    expect(onFileSelected).toHaveBeenCalledWith(csvFile);
  });
});
