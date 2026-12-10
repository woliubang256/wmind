package domain

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
)

// MapContentHash is stable across viewport changes and JSON object key ordering.
func MapContentHash(document []byte) string {
	decoder := json.NewDecoder(bytes.NewReader(document))
	decoder.UseNumber()
	var content map[string]any
	if json.Valid(document) && decoder.Decode(&content) == nil && content != nil {
		delete(content, "viewState")
		if canonical, err := json.Marshal(content); err == nil {
			document = canonical
		}
	}
	return RawMapDocumentHash(document)
}

// RawMapDocumentHash also matches baselines written by older desktop clients.
func RawMapDocumentHash(document []byte) string {
	sum := sha256.Sum256(document)
	return hex.EncodeToString(sum[:])
}
