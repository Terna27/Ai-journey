package services

import (
	"bytes"
	"io"
	"strings"
	"testing"
)

func TestValidatePrivateObjectPutInput(
	t *testing.T,
) {
	valid := PrivateObjectPutInput{
		ObjectKey:   "catalog-imports/41/package.zip",
		ContentType: "application/zip",
		SizeBytes:   1024,
		Body: bytes.NewReader(
			[]byte("catalog"),
		),
	}

	if err := validatePrivateObjectPutInput(valid); err != nil {
		t.Fatalf(
			"expected valid input, got %v",
			err,
		)
	}

	tests := []struct {
		name  string
		input PrivateObjectPutInput
	}{
		{
			name: "missing object key",
			input: PrivateObjectPutInput{
				SizeBytes: 1,
				Body: bytes.NewReader(
					[]byte("x"),
				),
			},
		},
		{
			name: "invalid size",
			input: PrivateObjectPutInput{
				ObjectKey: "catalog-imports/1/package.zip",
				Body: bytes.NewReader(
					[]byte("x"),
				),
			},
		},
		{
			name: "missing body",
			input: PrivateObjectPutInput{
				ObjectKey: "catalog-imports/1/package.zip",
				SizeBytes: 1,
			},
		},
	}

	for _, test := range tests {
		t.Run(
			test.name,
			func(t *testing.T) {
				if err :=
					validatePrivateObjectPutInput(
						test.input,
					); err == nil {
					t.Fatal(
						"expected validation error",
					)
				}
			},
		)
	}
}

func TestValidatePrivateObject(
	t *testing.T,
) {
	err := validatePrivateObject(
		PrivateObject{
			ObjectKey: "catalog-imports/41/package.zip",
			SizeBytes: 4096,
		},
		"catalog-imports/41/package.zip",
		4096,
	)
	if err != nil {
		t.Fatalf(
			"expected valid object, got %v",
			err,
		)
	}

	err = validatePrivateObject(
		PrivateObject{
			ObjectKey: "catalog-imports/99/package.zip",
			SizeBytes: 4096,
		},
		"catalog-imports/41/package.zip",
		4096,
	)
	if err == nil {
		t.Fatal(
			"expected object-key mismatch",
		)
	}

	err = validatePrivateObject(
		PrivateObject{
			ObjectKey: "catalog-imports/41/package.zip",
			SizeBytes: 2048,
		},
		"catalog-imports/41/package.zip",
		4096,
	)
	if err == nil {
		t.Fatal(
			"expected object-size mismatch",
		)
	}
}

func TestValidatePrivateObjectReader(
	t *testing.T,
) {
	reader := PrivateObjectReader{
		ObjectKey: "catalog-imports/41/package.zip",
		SizeBytes: 4096,
		Body: io.NopCloser(
			strings.NewReader("catalog"),
		),
	}
	defer reader.Body.Close()

	if err := validatePrivateObjectReader(
		reader,
		"catalog-imports/41/package.zip",
	); err != nil {
		t.Fatalf(
			"expected valid reader, got %v",
			err,
		)
	}

	invalid := PrivateObjectReader{
		ObjectKey: "catalog-imports/41/package.zip",
		SizeBytes: 4096,
	}

	if err := validatePrivateObjectReader(
		invalid,
		"catalog-imports/41/package.zip",
	); err == nil {
		t.Fatal(
			"expected missing-body validation error",
		)
	}
}
