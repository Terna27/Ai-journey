package services

import "testing"

func TestAdCheckoutCallbackRestrictsOrigin(t *testing.T) {
	wanted := "https://salemx.com.ng/advertiser/campaigns/7"
	for _, input := range []string{"https://evil.example/advertiser/campaigns/7", "https://salemx.com.ng.evil.example/advertiser/campaigns/7", "https://evil@salemx.com.ng/advertiser/campaigns/7", "http://salemx.com.ng/advertiser/campaigns/7", "https://salemx.com.ng/advertiser/campaigns/9"} {
		if actual := adsCheckoutCallback("", input, 7); actual != wanted {
			t.Fatalf("callback %s returned %s", input, actual)
		}
	}
	if actual := adsCheckoutCallback("", wanted, 7); actual != wanted {
		t.Fatal(actual)
	}
}
