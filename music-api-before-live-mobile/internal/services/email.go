package services

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

var (
	ErrEmailAPIKeyRequired = errors.New("email API key is required")
	ErrEmailFromRequired   = errors.New("email sender address is required")
)

type EmailService struct {
	APIKey     string
	From       string
	FromName   string
	HTTPClient *http.Client
}

func NewEmailService(
	apiKey string,
	from string,
	fromName string,
) (*EmailService, error) {
	apiKey = strings.TrimSpace(apiKey)
	from = strings.TrimSpace(from)
	fromName = strings.TrimSpace(fromName)

	if apiKey == "" {
		return nil, ErrEmailAPIKeyRequired
	}

	if from == "" {
		return nil, ErrEmailFromRequired
	}

	if fromName == "" {
		fromName = "SalemX"
	}

	return &EmailService{
		APIKey:   apiKey,
		From:     from,
		FromName: fromName,
		HTTPClient: &http.Client{
			Timeout: 15 * time.Second,
		},
	}, nil
}

type brevoEmailAddress struct {
	Email string `json:"email"`
	Name  string `json:"name,omitempty"`
}

type brevoEmailRequest struct {
	Sender      brevoEmailAddress   `json:"sender"`
	To          []brevoEmailAddress `json:"to"`
	Subject     string              `json:"subject"`
	HTMLContent string              `json:"htmlContent"`
}

func (s *EmailService) SendVerificationEmail(
	ctx context.Context,
	to string,
	name string,
	verificationURL string,
) error {
	body := brevoEmailRequest{
		Sender: brevoEmailAddress{
			Name:  s.FromName,
			Email: s.From,
		},
		To: []brevoEmailAddress{
			{
				Email: to,
				Name:  name,
			},
		},
		Subject: "Verify your SalemX email",
		HTMLContent: fmt.Sprintf(`
<!doctype html>
<html>
<body>
	<h2>Verify your email</h2>

	<p>Hello %s,</p>

	<p>
		Welcome to SalemX! Please verify your email
		address to finish setting up your account.
	</p>

	<p>
		<a href="%s">
			Verify email address
		</a>
	</p>

	<p>
		This verification link expires in 1 hour.
	</p>

	<p>
		If you did not create this account,
		you can ignore this email.
	</p>
</body>
</html>
`,
			htmlEscape(name),
			htmlEscape(verificationURL),
		),
	}

	return s.send(ctx, body)
}

func (s *EmailService) SendPasswordResetEmail(
	ctx context.Context,
	to string,
	name string,
	resetURL string,
) error {
	body := brevoEmailRequest{
		Sender: brevoEmailAddress{
			Name:  s.FromName,
			Email: s.From,
		},
		To: []brevoEmailAddress{
			{
				Email: to,
				Name:  name,
			},
		},
		Subject: "Reset your SalemX password",
		HTMLContent: fmt.Sprintf(`
<!doctype html>
<html>
<body>
	<h2>Reset your password</h2>

	<p>Hello %s,</p>

	<p>
		We received a request to reset the password
		for your SalemX account.
	</p>

	<p>
		<a href="%s">
			Reset password
		</a>
	</p>

	<p>
		This reset link expires in 1 hour and can
		only be used once.
	</p>

	<p>
		If you did not request a password reset, you
		can ignore this email — your password remains
		unchanged.
	</p>
</body>
</html>
`,
			htmlEscape(name),
			htmlEscape(resetURL),
		),
	}

	return s.send(ctx, body)
}

func (s *EmailService) send(
	ctx context.Context,
	body brevoEmailRequest,
) error {
	payload, err := json.Marshal(body)
	if err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		"https://api.brevo.com/v3/smtp/email",
		bytes.NewReader(payload),
	)
	if err != nil {
		return err
	}

	req.Header.Set(
		"api-key",
		s.APIKey,
	)

	req.Header.Set(
		"Content-Type",
		"application/json",
	)

	req.Header.Set(
		"Accept",
		"application/json",
	)

	resp, err := s.HTTPClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 ||
		resp.StatusCode >= 300 {

		responseBody, readErr :=
			io.ReadAll(
				io.LimitReader(
					resp.Body,
					4096,
				),
			)

		if readErr != nil {
			return fmt.Errorf(
				"brevo returned status %d",
				resp.StatusCode,
			)
		}

		return fmt.Errorf(
			"brevo returned status %d: %s",
			resp.StatusCode,
			strings.TrimSpace(
				string(responseBody),
			),
		)
	}

	return nil
}

func htmlEscape(value string) string {
	replacer := strings.NewReplacer(
		"&", "&amp;",
		"<", "&lt;",
		">", "&gt;",
		`"`, "&#34;",
		"'", "&#39;",
	)

	return replacer.Replace(value)
}
