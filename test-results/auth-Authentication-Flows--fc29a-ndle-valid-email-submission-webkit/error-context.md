# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth.spec.ts >> Authentication Flows >> should handle valid email submission
- Location: e2e\auth.spec.ts:31:3

# Error details

```
Test timeout of 30000ms exceeded.
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - generic [ref=e3]:
    - generic [ref=e4]:
      - generic [ref=e5]:
        - link "Go to home" [ref=e6]:
          - /url: /
          - generic [ref=e10]:
            - text: Track
            - emphasis [ref=e11]: "-MyMoney"
        - generic [ref=e12]: Thanks for choosing us.
      - heading "Build the money habit that changes everything." [level=2] [ref=e13]
      - generic [ref=e14]:
        - generic [ref=e15]:
          - generic [ref=e16]: 💡
          - generic [ref=e17]:
            - strong [ref=e18]: Awareness beats willpower.
            - paragraph [ref=e19]: You can't manage what you can't see — we show every dollar, rupee, or euro clearly.
        - generic [ref=e20]:
          - generic [ref=e21]: 🌱
          - generic [ref=e22]:
            - strong [ref=e23]: Pay yourself first, always.
            - paragraph [ref=e24]: Set aside for future-you before anything else — small, automatic, compounding.
        - generic [ref=e25]:
          - generic [ref=e26]: 🧭
          - generic [ref=e27]:
            - strong [ref=e28]: A budget is a plan for freedom.
            - paragraph [ref=e29]: Needs, wants, savings — the 60/20/20 split keeps your money honest.
        - generic [ref=e30]:
          - generic [ref=e31]: 🛡️
          - generic [ref=e32]:
            - strong [ref=e33]: Insure the life you've built.
            - paragraph [ref=e34]: Emergency fund, term cover, health — the three walls that stop one bad month from undoing a decade.
    - generic [ref=e35]:
      - generic [ref=e36]:
        - heading "Login to your account" [level=1] [ref=e37]
        - paragraph [ref=e38]: Enter your email and we'll send a 10-character verification code — no password required.
      - generic [ref=e39]:
        - generic [ref=e40]: Email address
        - textbox "you@example.com" [active] [ref=e41]: test@example.com
        - button "Continue" [disabled] [ref=e42]
      - paragraph [ref=e43]: Secured by one-time verification code
    - generic [ref=e46]: Track-MyMoney · Your data stays yours.
  - button "Open Next.js Dev Tools" [ref=e52] [cursor=pointer]
  - alert [ref=e56]
```